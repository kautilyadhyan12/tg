import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { AppState, PixelRatio, Platform, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import * as Sharing from "expo-sharing";
import type { Meal, MealItem } from "@app/shared";
import { App } from "../../src/App";
import type { TextStore } from "../../src/screens/food/outbox";
import type { Ask, AskInit } from "../../src/session/calls";
import { RAVI, fakeServer, kept, lost, memoryStore, tokens, type Reply } from "../kit";

// Share a meal (ROADMAP Stage 5 39c), through the whole app: the Food tab, a logged meal's box with Share beside Edit,
// Share at the end of the line that says a meal was added, and the Share page's two cards (Your photo and Sticker). The
// worst thing it could do to a real person: say something false about their meal: numbers or foods its own box does not
// show, a meal still waiting to be sent, or the scan's estimate shown as an exact count. Then: the foods are listed while
// they fit in four lines, at the page's size and the picture's alike, else counted; and the card is made into a picture
// on the phone and handed to the phone's own share list.

const extra = { copyName: "Feature 2", apiUrl: "http://localhost:3000" };
const { shots } = jest.requireMock<{ shots: { made: { view: unknown; options: { format: string; width: number; height: number } }[]; fails: boolean } }>("react-native-view-shot");
const DINNER = "6f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f";
const IRON = "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f";
const noWait = () => Promise.resolve();
const ok = (body: unknown) => (): Reply => ({ status: 200, body });

let wasOS: typeof Platform.OS;
afterEach(() => {
  Object.defineProperty(Platform, "OS", { value: wasOS, configurable: true });
});
beforeEach(() => {
  wasOS = Platform.OS;
  Object.defineProperty(Platform, "OS", { value: "android", configurable: true });
  jest.spyOn(AppState, "addEventListener").mockImplementation(() => ({ remove: () => undefined }));
  shots.made = [];
  shots.fails = false;
  jest.mocked(Sharing.shareAsync).mockClear();
});

/** A food as the server keeps it in a meal. */
function food(name: string, kcal: number, g: { p: number; c: number; f: number }, more: Partial<MealItem> = {}): MealItem {
  return {
    name, canonical: name.toLowerCase().replace(/[^a-z]+/g, "_"), gramsPoint: 100, gramsRange: [100, 100], portionSource: "default", nutritionSource: "usda",
    kcalPoint: kcal, kcalLow: kcal, kcalHigh: kcal, proteinG: g.p, carbsG: g.c, fatG: g.f, ...more,
  };
}
const RIBS = food("BBQ ribs", 397, { p: 29.06, c: 0, f: 30.3 });
const TOAST = food("Toast", 160, { p: 5, c: 30, f: 2 });
const TOAST_MEAL = "7a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const POTATOES = food("Roasted potatoes", 148, { p: 2.51, c: 23.4, f: 4.48 });
const SALAD = food("Tomato and cucumber salad", 95, { p: 1.43, c: 7.5, f: 6.5 });
// What the photo saw, the food its numbers are from, and the scan's own estimate for it.
const CURRY = food("Chicken curry", 462, { p: 31.6, c: 14.2, f: 30.5 }, { nutritionSource: "estimate" });

/** Tonight's dinner, its totals the sum of its foods, as the server adds them. */
function dinner(items: MealItem[], id = DINNER, name = "Dinner out"): Meal {
  const sum = (pick: (i: MealItem) => number) => items.reduce((n, i) => n + pick(i), 0);
  const now = new Date();
  return {
    id, takenAt: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 30).toISOString(), mealType: "dinner", mealName: name, items,
    totals: { kcalPoint: sum((i) => i.kcalPoint), kcalLow: sum((i) => i.kcalLow), kcalHigh: sum((i) => i.kcalHigh), proteinG: sum((i) => i.proteinG), carbsG: sum((i) => i.carbsG), fatG: sum((i) => i.fatG) },
    confirmed: true, origin: "manual", portionSource: "default", nutritionSources: ["usda"], calcVersion: 1, itemsVersion: "v1",
  };
}

const OATS = {
  canonical: "oats_rolled", name: "Oats, rolled", kcal: 379, proteinG: 13.2, carbsG: 67.7, fatG: 6.5, fiberG: 10.1, serving: 40, unit: "g", source: "usda",
  measures: [{ id: "g", name: "g", grams: 1 }, { id: "usda-1", name: "cup", grams: 81 }], startsAt: { measure: "usda-1", amount: 1 }, startsKcal: 307,
};
const OATS_ITEM = food("Oats, rolled", 307, { p: 10.7, c: 54.8, f: 5.3 }, { canonical: "oats_rolled", gramsPoint: 81, gramsRange: [81, 81], measure: { id: "usda-1", name: "cup", amount: 1 } });
const OATS_TOTALS = { kcalPoint: 307, kcalLow: 307, kcalHigh: 307, proteinG: 10.7, carbsG: 54.8, fatG: 5.3 };

const place = (id: string, name: string, isMember: boolean) => ({
  id, name, slug: name.toLowerCase().replace(/ /g, "-"), city: null, orgType: "gym", clockFormat: "12h", timezone: "Asia/Kolkata", locale: "en",
  currencyDisplay: "INR", status: "active", staffRole: null, isMember, joinedAt: isMember ? "2026-10-01T00:00:00.000Z" : null,
});

/** The phone's file of meals waiting to be sent. */
function files(): (userId: string) => TextStore {
  const kept = new Map<string, string>();
  return (userId) => ({
    read: () => Promise.resolve(kept.get(userId) ?? null),
    write: (text) => {
      kept.set(userId, text);
      return Promise.resolve();
    },
  });
}

/** A server holding the person's meals: GET lists them, POST keeps one (or, with `lost`, never answers); a change to one
 *  never answers (no signal); every request kept. */
function mealServer(meals: Meal[], opts: { lost?: boolean; listFails?: boolean } = {}) {
  const server = fakeServer({
    "/v1/auth/refresh": ok({ tokens: tokens(2) }),
    "/v1/nutrition/targets": ok({ targets: null, missing: ["goal"], targetWrongSide: false, source: "app", appTargets: null, own: null, ownHeld: null }),
    "/v1/nutrition/foods": ok({ items: [OATS] }),
    "/v1/nutrition/foods/recent": ok({ items: [] }),
    "/v1/nutrition/meals/preview": ok({ items: [OATS_ITEM], totals: OATS_TOTALS }),
    "/v1/orgs/mine": ok({ orgs: [place(IRON, "Iron House Fitness", true)], formerOrgs: [] }),
  });
  const ask: Ask = async (url: string, init: AskInit) => {
    const path = new URL(url).pathname;
    const method = init.method ?? "GET";
    const answer = (reply: Reply) => ({ ok: reply.status < 300, status: reply.status, json: () => Promise.resolve(reply.body) });
    const measuresOf = /^\/v1\/nutrition\/meals\/([0-9a-f-]{36})\/measures$/.exec(path)?.[1];
    if (measuresOf !== undefined) {
      server.asked.push({ method, path, body: undefined, headers: init.headers ?? {} });
      const meal = meals.find((m) => m.id === measuresOf);
      return answer(meal === undefined ? { status: 404, body: { error: "not_found", message: "Not found", requestId: "r" } } : { status: 200, body: { measures: meal.items.map(() => OATS.measures) } });
    }
    if (method === "PATCH" && /^\/v1\/nutrition\/meals\/[0-9a-f-]{36}$/.test(path)) {
      server.asked.push({ method, path, body: undefined, headers: init.headers ?? {} });
      return lost() as never;
    }
    if (path !== "/v1/nutrition/meals") return server.ask(url, init);
    const body = init.body === undefined ? undefined : (JSON.parse(init.body) as { id: string; mealName: string; takenAt: string; mealType: Meal["mealType"] });
    server.asked.push({ method, path, body, headers: init.headers ?? {} });
    if (method === "POST" && body !== undefined) {
      if (opts.lost === true) return lost() as never;
      const meal: Meal = { ...dinner([OATS_ITEM], body.id, body.mealName), takenAt: body.takenAt, mealType: body.mealType };
      meals.unshift(meal);
      return answer({ status: 201, body: { meal } });
    }
    if (opts.listFails === true) return answer({ status: 503, body: { error: "unavailable", message: "Try again.", requestId: "r" } });
    return answer({ status: 200, body: { items: [...meals].sort((a, b) => Date.parse(b.takenAt) - Date.parse(a.takenAt)), nextCursor: null } });
  };
  return { ...server, ask };
}

async function openFood(server: ReturnType<typeof mealServer>) {
  await render(<App extra={extra} ask={server.ask} store={memoryStore(kept(1, RAVI))} wait={noWait} mealStore={files()} />);
  await fireEvent.press(await screen.findByRole("tab", { name: "Food" }));
}

/** The Share page laid out in a phone's room, and the meal's foods laid out at both sizes in so many lines; `null`: never
 *  laid out. */
async function shareShown(lines: [number, number] | null = [2, 2]) {
  expect(await screen.findByText("Share your meal")).toBeTruthy();
  await act(async () => {
    await fireEvent(screen.getByTestId("share-reel-box"), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 560 } } });
    await Promise.resolve();
  });
  if (lines === null) return;
  await measured(...lines);
  expect(await screen.findByTestId("share-card-sticker")).toBeTruthy();
}

/** The foods' line laid out, unseen, in so many lines at the page's size and at the picture's. */
async function measured(pageLines: number, pictureLines: number) {
  const line = { text: "", x: 0, y: 0, width: 1, height: 1, ascender: 1, capHeight: 1, descender: 0, xHeight: 1 };
  await act(async () => {
    await fireEvent(await screen.findByTestId("share-foods-fit-0", { includeHiddenElements: true }), "textLayout", { nativeEvent: { lines: Array.from({ length: pageLines }, () => line) } });
    await fireEvent(screen.getByTestId("share-foods-fit-1", { includeHiddenElements: true }), "textLayout", { nativeEvent: { lines: Array.from({ length: pictureLines }, () => line) } });
  });
}

/** Tonight's dinner's box, opened from the Food tab, then its Share. */
async function shareDinner(items: MealItem[], lines: [number, number] | null = [2, 2]) {
  const server = mealServer([dinner(items)]);
  await openFood(server);
  await fireEvent.press(await screen.findByRole("button", { name: /^Dinner out, / }));
  await fireEvent.press(await screen.findByRole("button", { name: "Share Dinner out" }));
  await shareShown(lines);
  return server;
}

async function swipeTo(i: number) {
  const step = 400 * 0.72 + 12;
  await act(async () => {
    await fireEvent.scroll(screen.getByTestId("share-reel"), { nativeEvent: { contentOffset: { x: i * step, y: 0 }, contentSize: { width: 1200, height: 560 }, layoutMeasurement: { width: 400, height: 560 } } });
    await Promise.resolve();
  });
}

/** The picture of the card shown, drawn and handed to the phone's share list. */
async function shareThePicture() {
  await fireEvent.press(screen.getByRole("button", { name: "Share" }));
  const made = await screen.findByTestId("share-picture");
  await act(async () => {
    await fireEvent(made, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 1080, height: 1920 } } });
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
  return within(made);
}

const KINDS = ["photo", "sticker"] as const;
const card = (kind: (typeof KINDS)[number]) => within(screen.getByTestId(`share-card-${kind}`));

describe("the worst thing: a card says only what the meal's box says", () => {
  it("the box's own calories, protein, carbs, fat and foods, on both cards and on the picture that leaves the phone; the scan's estimate reads about", async () => {
    const s = await shareDinner([RIBS, POTATOES, CURRY]);
    // The box under the Share page: "about 1,007 kcal · Protein 63 g · Carbs 38 g · Fat 65 g" (29.06 + 2.51 + 31.6 = 63.17;
    // 0 + 23.4 + 14.2 = 37.6; 30.3 + 4.48 + 30.5 = 65.28).
    expect(screen.getByText(/^about 1,007 kcal · Protein 63 g · Carbs 38 g · Fat 65 g$/)).toBeTruthy();
    for (const kind of KINDS) {
      const c = card(kind);
      expect(c.getByText("~1,007")).toBeTruthy();
      expect(c.queryByText("1,007")).toBeNull();
      for (const [value, word] of [["kcal", null], ["63", "g protein"], ["38", "g carbs"], ["65", "g fat"]] as const) {
        expect(c.getByText(value)).toBeTruthy();
        if (word !== null) expect(c.getByText(word)).toBeTruthy();
      }
      expect(c.getByText("BBQ ribs · Roasted potatoes · Chicken curry")).toBeTruthy();
      expect(c.getByText(/^Dinner/)).toBeTruthy();
      // A member's meal carries no business's name (Kd, 39c's click-through: "the business name in meal and runing is not
      // needed").
      expect(c.queryByTestId("share-business")).toBeNull();
      expect(c.queryByText("Iron House Fitness")).toBeNull();
    }
    expect(screen.getByLabelText("Your photo card: about 1,007 kcal, Dinner")).toBeTruthy();
    await swipeTo(1);
    const made = await shareThePicture();
    expect(made.getByText("~1,007")).toBeTruthy();
    expect(made.getByText("63")).toBeTruthy();
    expect(made.getByText("BBQ ribs · Roasted potatoes · Chicken curry")).toBeTruthy();
    expect(made.queryByText("Iron House Fitness")).toBeNull();
    await waitFor(() => {
      expect(Sharing.shareAsync).toHaveBeenCalledTimes(1);
    });
    expect(shots.made.map((m) => m.options)).toEqual([expect.objectContaining({ format: "png", width: 1080, height: 1920 })]);
    const [uri, options] = jest.mocked(Sharing.shareAsync).mock.calls[0] ?? [];
    expect(uri).toMatch(/KWAZO Dinner sticker\.png$/);
    expect(options).toEqual({ mimeType: "image/png", dialogTitle: "Share your meal" });
    // Nothing about the card went to the server: what it read, it read.
    expect(s.asked.filter((one) => one.method !== "GET" && !one.path.startsWith("/v1/auth/"))).toEqual([]);
  });

  it("an exact meal reads its calories as they are, with no about", async () => {
    await shareDinner([RIBS, POTATOES, SALAD]);
    expect(screen.getByText(/^640 kcal · Protein 33 g · Carbs 31 g · Fat 41 g$/)).toBeTruthy();
    for (const kind of KINDS) {
      expect(card(kind).getByText("640")).toBeTruthy();
      expect(card(kind).queryByText(/^~/)).toBeNull();
    }
    expect(screen.getByLabelText("Your photo card: 640 kcal, Dinner")).toBeTruthy();
  });

  it("a meal still waiting to be sent has no Share in its box, nor at the end of the line that says it was added", async () => {
    const s = mealServer([], { lost: true });
    await openFood(s);
    await addOats();
    expect(await screen.findByText("Oats, rolled added.")).toBeTruthy();
    expect(await screen.findByText("Waiting to send")).toBeTruthy();
    await waitFor(() => {
      expect(s.asked.some((a) => a.method === "POST" && a.path === "/v1/nutrition/meals")).toBe(true);
    });
    expect(screen.queryByRole("button", { name: "Share Oats, rolled" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: /^Oats, rolled, 307 kcal, waiting to send$/ }));
    expect(await screen.findByText("Saved on this phone. It’s sent when you’re online.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Edit" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Share/ })).toBeNull();
  });
});

/** Adds a cup of oats to Breakfast from the Food tab's Meals, as the person does. */
async function addOats() {
  await fireEvent.press(await screen.findByRole("button", { name: "Add to Breakfast" }));
  await fireEvent.changeText(screen.getByLabelText("Search food"), "oats");
  await fireEvent.press(await screen.findByRole("button", { name: "Oats, rolled, 307 kcal · 1 cup, USDA" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Add Oats, rolled · 307 kcal" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Save meal to Breakfast" }));
}

describe("where Share is", () => {
  it("a saved meal with a change still waiting to be sent has no Share in its box: it would show numbers the account does not hold (round one, T3)", async () => {
    const s = mealServer([dinner([RIBS, POTATOES, SALAD])]);
    await openFood(s);
    await fireEvent.press(await screen.findByRole("button", { name: "Dinner out, 640 kcal" }));
    expect(screen.getByRole("button", { name: "Share Dinner out" })).toBeTruthy();
    await fireEvent.press(await screen.findByRole("button", { name: /^Change BBQ ribs/ }));
    await fireEvent.press(await screen.findByRole("button", { name: "Remove from meal" }));
    await fireEvent.press(screen.getByRole("button", { name: "Remove food" }));
    expect(await screen.findByText("BBQ ribs removed from Dinner out.")).toBeTruthy();
    await waitFor(() => {
      expect(s.asked.some((a) => a.method === "PATCH")).toBe(true);
    });
    // Opened again while the change waits: its box shows the new numbers, and no Share.
    await fireEvent.press(await screen.findByRole("button", { name: /^Dinner out, 243 kcal, waiting to send$/ }));
    expect(await screen.findByRole("button", { name: "Edit" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Share Dinner out" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Share/ })).toBeNull();
  });

  it("the line that says a meal was added ends with Share once the account holds it, and opens that meal's card", async () => {
    // Breakfast already holds toast: Share opens the meal just added, never another of its section (round one, T5).
    await openFood(mealServer([{ ...dinner([TOAST], TOAST_MEAL, "Toast"), mealType: "breakfast" }]));
    await addOats();
    expect(await screen.findByText("Oats, rolled added.")).toBeTruthy();
    await fireEvent.press(await screen.findByRole("button", { name: "Share Oats, rolled" }));
    await shareShown([1, 1]);
    // A cup of oats: 307 kcal, 10.7 g protein, 54.8 g carbs, 5.3 g fat, as its box would say them.
    for (const kind of KINDS) {
      const c = card(kind);
      for (const value of ["307", "11", "55", "5", "Oats, rolled"]) expect(c.getByText(value)).toBeTruthy();
      expect(c.queryByText(/Toast/)).toBeNull();
      expect(c.getByText(/^Breakfast/)).toBeTruthy();
    }
  });

  it("with the day's meals not loading, a meal sent ends its added line with Share, as its box offers it (round one, L1)", async () => {
    const s = mealServer([], { listFails: true });
    await openFood(s);
    expect(await screen.findByText("Your meals couldn’t load.")).toBeTruthy();
    // No meal's section is drawn: the person adds from Search, at the top.
    await fireEvent.press(await screen.findByRole("button", { name: "Search" }));
    await fireEvent.changeText(await screen.findByLabelText("Search food"), "oats");
    await fireEvent.press(await screen.findByRole("button", { name: "Oats, rolled, 307 kcal · 1 cup, USDA" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Add Oats, rolled · 307 kcal" }));
    await fireEvent.press(await screen.findByRole("button", { name: /^Save meal to / }));
    expect(await screen.findByText("Oats, rolled added.")).toBeTruthy();
    await fireEvent.press(await screen.findByRole("button", { name: "Share Oats, rolled" }));
    await shareShown([1, 1]);
    expect(card("sticker").getByText("Oats, rolled")).toBeTruthy();
  });

  it("beside Edit in a meal's box; closing the Share page leaves the box open as it was", async () => {
    await shareDinner([RIBS, POTATOES, SALAD]);
    // The Share page's ✕, over the box's own.
    const closes = screen.getAllByRole("button", { name: "Close" });
    expect(closes).toHaveLength(2);
    const shareClose = closes[1];
    if (shareClose === undefined) throw new Error("the Share page has no Close");
    await fireEvent.press(shareClose);
    await waitFor(() => {
      expect(screen.queryByText("Share your meal")).toBeNull();
    });
    expect(screen.getByRole("button", { name: "Share Dinner out" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Edit" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove meal" })).toBeTruthy();
  });
});

describe("the foods: listed while they fit in four lines, else how many", () => {
  it("measured at the card's left side's width, at the card's size on the page and at the picture's (round one, T2)", async () => {
    await shareDinner([RIBS, POTATOES, SALAD]);
    const width = (at: number) => StyleSheet.flatten(screen.getByTestId(`share-foods-fit-box-${String(at)}`, { includeHiddenElements: true }).props.style as StyleProp<ViewStyle>).width;
    // The card on the page is 400 × 0.72 wide; the picture is 1080 wide on the phone's own pixels.
    expect(width(0)).toBeCloseTo((214 * 400 * 0.72) / 360);
    expect(width(1)).toBeCloseTo((214 * 1080) / 360 / PixelRatio.get());
  });

  it("never laid out (no phone has been seen not to): how many after a moment, never waited on for good (round one, T1)", async () => {
    await shareDinner([RIBS, POTATOES, SALAD], null);
    expect(screen.getByText("Loading your card…")).toBeTruthy();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1700));
    });
    for (const kind of KINDS) {
      expect(card(kind).getByText("3 foods")).toBeTruthy();
      expect(card(kind).queryByText(/BBQ ribs/)).toBeNull();
    }
    await swipeTo(1);
    expect(screen.getByRole("button", { name: "Share" })).toBeEnabled();
  });

  it("four lines at both sizes: every food", async () => {
    await shareDinner([RIBS, POTATOES, SALAD], [4, 4]);
    for (const kind of KINDS) expect(card(kind).getByText("BBQ ribs · Roasted potatoes · Tomato and cucumber salad")).toBeTruthy();
  });

  it("five lines at the picture's size, though four on the page: how many, on the page and in the picture alike", async () => {
    await shareDinner([RIBS, POTATOES, SALAD], [4, 5]);
    for (const kind of KINDS) {
      expect(card(kind).getByText("3 foods")).toBeTruthy();
      expect(card(kind).queryByText(/BBQ ribs/)).toBeNull();
    }
    await swipeTo(1);
    const made = await shareThePicture();
    expect(made.getByText("3 foods")).toBeTruthy();
    expect(made.queryByText(/BBQ ribs/)).toBeNull();
  });

  it("five on the page's size alone: how many", async () => {
    await shareDinner([RIBS, POTATOES, SALAD], [5, 3]);
    expect(card("photo").getByText("3 foods")).toBeTruthy();
  });
});

describe("Edit card", () => {
  it("a title emptied leaves no title: the day alone (Kd, 39c's click-through)", async () => {
    await shareDinner([RIBS, POTATOES, SALAD]);
    await fireEvent.press(screen.getByRole("button", { name: "Edit card" }));
    await fireEvent.changeText(screen.getByDisplayValue("Dinner"), "");
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    for (const kind of KINDS) {
      expect(card(kind).queryByText(/Dinner/)).toBeNull();
      expect(card(kind).getByText(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2} [A-Z][a-z]{2}$/)).toBeTruthy();
    }
    expect(screen.getByLabelText("Your photo card: 640 kcal")).toBeTruthy();
  });

  it("the title starts as which of the day's meals it is; a switch for protein, carbs, fat and the foods, never the calories", async () => {
    await shareDinner([RIBS, POTATOES, SALAD]);
    await fireEvent.press(screen.getByRole("button", { name: "Edit card" }));
    expect(await screen.findByText("On the card")).toBeTruthy();
    expect(screen.getByDisplayValue("Dinner")).toBeTruthy();
    for (const name of ["Protein", "Carbs", "Fat", "Foods"]) expect(screen.getByLabelText(name)).toBeTruthy();
    expect(screen.queryByLabelText("Calories")).toBeNull();
    await fireEvent(screen.getByLabelText("Protein"), "valueChange", false);
    await fireEvent(screen.getByLabelText("Foods"), "valueChange", false);
    await fireEvent.changeText(screen.getByDisplayValue("Dinner"), "Friday ribs");
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    for (const kind of KINDS) {
      const c = card(kind);
      expect(c.queryByText("g protein")).toBeNull();
      expect(c.queryByText(/BBQ ribs ·/)).toBeNull();
      expect(c.getByText("640")).toBeTruthy();
      expect(c.getByText("g carbs")).toBeTruthy();
      expect(c.getByText(/^Friday ribs/)).toBeTruthy();
    }
  });
});
