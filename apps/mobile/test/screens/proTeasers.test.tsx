import { fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { PRO_ONLY } from "@app/shared";
import { App } from "../../src/App";
import type { BuyAnswer, Interval, PricesAnswer, PurchaseStore } from "../../src/purchases/port";
import { PRO_WORDS } from "../../src/screens/pro/ProPage";
import * as ProState from "../../src/screens/pro/ProState";
import { PRO_LINES, SEE_PRO } from "../../src/screens/pro/ProTeaser";
import { Nutrients } from "../../src/screens/food/MoreFigures";
import { PaceCard } from "../../src/screens/running/RunParts";
import { RAVI, dayKey, fakeServer, kept, memoryStore, tokens, type Reply, type Route } from "../kit";

// What only KWAZO Pro has, as a free person sees it (ROADMAP Stage 5 21e-iii; Kd's drawing of 2026-12-14): a look of the
// thing from one example, fading under KWAZO Pro and See KWAZO Pro, in its own box alone. The server is the kit's; the
// person's plan is `world.pro`, as GET /v1/entitlements/me answers it.
//
// THE WORST THING: Ravi pays and still meets the look, or never gets his things once he has paid. The first two tests.

const extra = { copyName: "Feature 1", apiUrl: "http://localhost:3000" };
const noWait = () => Promise.resolve();
const ok = (body: unknown) => (): Reply => ({ status: 200, body });
const LOCKED: Reply = { status: 403, body: PRO_ONLY };
const PLAN = { kcal: 2300, bmr: 1600, tdee: 2300, proteinG: 120, carbsG: 280, fatG: 75, noCalorieCut: false };
const TARGETS = { targets: PLAN, missing: [], targetWrongSide: false, source: "app", appTargets: PLAN, own: null, ownHeld: null };
const FREE_VIEW = { own: null, businesses: [] };
const PRO_VIEW = { own: { interval: "month", from: "google_play", status: "active", renews: true, periodEnd: "2027-01-14T12:00:00.000Z" }, businesses: [] };
const runPlanNone = (why: "pro_only" | "safe_mode") => ({ answers: null, plan: { kind: "none", why }, today: dayKey(0), choice: "suggested", own: null, capM: null, gymChoice: null, gyms: [] });
/** The paid things a free person's phone must never ask for. */
const PAID = ["/v1/nutrition/suggestions", "/v1/nutrition/diet-plan", "/v1/nutrition/gym-meal-plans", "/v1/nutrition/daily-amounts", "/v1/progress/predictions"];

interface World { pro: boolean; runPlan?: unknown }

function server(world: World, more: Record<string, Route> = {}) {
  const paid = (reply: () => Reply) => (): Reply => (world.pro ? reply() : LOCKED);
  return fakeServer({
    "/v1/auth/refresh": ok({ tokens: tokens(2) }),
    "/v1/entitlements/me": () => ({ status: 200, body: { entitlements: { pro_features: world.pro }, source: world.pro ? "own_subscription" : "free" } }),
    "/v1/subscription": () => ({ status: 200, body: world.pro ? PRO_VIEW : FREE_VIEW }),
    "/v1/nutrition/targets": ok(TARGETS),
    "/v1/nutrition/meals": ok({ items: [], nextCursor: null }),
    "/v1/nutrition/suggestions": paid(ok({ status: "needs_answers", missing: ["diet"] })),
    "/v1/nutrition/daily-amounts": paid(ok({ forWhom: "women aged 19 to 30", amounts: {} })),
    "/v1/progress/predictions": paid(() => ({ status: 503, body: { error: "unavailable", message: "Try again." } })),
    "/v1/geo/run-plan": () => ({ status: 200, body: world.runPlan ?? (world.pro ? { answers: null, plan: null } : runPlanNone("pro_only")) }),
    ...more,
  });
}

const asks = (s: ReturnType<typeof server>, path: string) => s.asked.filter((a) => a.path === path).length;
const paidAsked = (s: ReturnType<typeof server>) => PAID.filter((path) => asks(s, path) > 0);

async function open(s: ReturnType<typeof server>, purchases: PurchaseStore | null = null) {
  await render(<App extra={extra} ask={s.ask} store={memoryStore(kept(1))} wait={noWait} purchases={purchases} />);
  await screen.findAllByRole("tab");
}
const openTab = async (name: string) => {
  await fireEvent.press(await screen.findByRole("tab", { name }));
};
const openWhatToEat = async () => {
  await openTab("Food");
  await fireEvent.press(await screen.findByRole("tab", { name: "What to eat" }));
};

const PRICES: PricesAnswer = {
  kind: "ok",
  monthly: { interval: "month", price: 7.99, priceText: "$7.99", perMonthText: null },
  yearly: { interval: "year", price: 69.99, priceText: "$69.99", perMonthText: "$5.83" },
};
function fakeStore(buy: BuyAnswer = { kind: "bought" }): PurchaseStore & { calls: string[] } {
  const calls: string[] = [];
  return {
    name: "Google Play",
    seller: "google_play",
    test: false,
    calls,
    prepare: () => Promise.resolve(true),
    prices: () => Promise.resolve(PRICES),
    buy: (userId: string, interval: Interval) => {
      calls.push(`buy ${userId} ${interval}`);
      return Promise.resolve(buy);
    },
    restore: () => Promise.resolve({ kind: "restored" }),
    packPrice: () => Promise.resolve({ kind: "none" }),
    buyPack: () => Promise.resolve({ kind: "failed" }),
  };
}

describe("what only KWAZO Pro has (the worst thing: somebody who pays meets the look, or never gets his things)", () => {
  it("WORST THING: Ravi, who pays, sees no look anywhere, and his things are asked for", async () => {
    const s = server({ pro: true });
    await open(s);
    await openWhatToEat();
    await waitFor(() => {
      expect(asks(s, "/v1/nutrition/diet-plan")).toBeGreaterThan(0);
    });
    await openTab("Dashboard");
    await openTab("Me");
    await fireEvent.press(await screen.findByRole("button", { name: "Progress" }));
    await waitFor(() => {
      expect(asks(s, "/v1/progress/predictions")).toBeGreaterThan(0);
    });
    expect(screen.queryAllByTestId(/^pro-teaser-/)).toEqual([]);
    expect(screen.queryByText(PRO_LINES.eat)).toBeNull();
  });

  it("WORST THING: the moment the server holds Ravi's purchase, the look goes and his meal plan is read", async () => {
    const world: World = { pro: false };
    const s = server(world, {
      "/v1/subscription/check": () => {
        world.pro = true;
        return { status: 200, body: { view: PRO_VIEW, read: "read" } };
      },
    });
    await open(s, fakeStore());
    await openWhatToEat();
    const look = await screen.findByTestId("pro-teaser-eat");
    expect(asks(s, "/v1/nutrition/diet-plan")).toBe(0);
    await fireEvent.press(within(look).getByRole("button", { name: SEE_PRO }));
    await fireEvent.press(await screen.findByTestId("pro-choice-monthly"));
    await fireEvent.press(screen.getByLabelText("Continue · $7.99 a month"));
    expect((await screen.findAllByText(PRO_WORDS.haveTitle)).length).toBeGreaterThan(0);
    await fireEvent.press(screen.getByLabelText("Done"));
    await waitFor(() => {
      expect(screen.queryByTestId("pro-teaser-eat")).toBeNull();
    });
    await waitFor(() => {
      expect(asks(s, "/v1/nutrition/diet-plan")).toBeGreaterThan(0);
    });
  });

  it("WORST THING: joining a business that pays, on the Gym tab, takes the look away at once, and their things are asked for", async () => {
    const IRON = { id: "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f", name: "Iron House", city: "Pune", orgType: "gym" };
    const INVITE = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";
    const world: World = { pro: false };
    let member = false;
    const s = server(world, {
      "/v1/orgs/mine": () => ({
        status: 200,
        body: {
          orgs: member ? [{ ...IRON, slug: "iron-house", timezone: "Asia/Kolkata", locale: "en", currencyDisplay: "INR", status: "active", staffRole: null, isMember: true, joinedAt: "2026-10-01T00:00:00.000Z" }] : [],
          formerOrgs: [],
        },
      }),
      "/v1/orgs/invitations": () => ({
        status: 200,
        body: { address: RAVI.email, addressProved: true, invitations: member ? [] : [{ id: INVITE, state: "pending", gym: IRON, canTakeMembers: true, notMe: false, yourPlan: null, waiver: null }] },
      }),
      [`/v1/orgs/invitations/${INVITE}/accept`]: () => {
        member = true;
        // The server gives a member of a paying business everything KWAZO Pro has from this moment.
        world.pro = true;
        return { status: 200, body: { outcome: "joined", gym: { id: IRON.id, slug: "iron-house", name: IRON.name, orgType: IRON.orgType }, featuresOn: true } };
      },
    });
    await render(<App extra={extra} ask={s.ask} store={memoryStore(kept(1))} wait={noWait} />);
    // The invitation waiting is asked first, before the tabs: put off here, and answered on the Gym tab.
    await fireEvent.press(await screen.findByRole("button", { name: "Not now" }));
    expect(await screen.findByTestId("pro-teaser-eat")).toBeTruthy();
    const gym = (await screen.findAllByRole("tab"))[3];
    if (gym === undefined) throw new Error("no fourth tab");
    await fireEvent.press(gym);
    await fireEvent.press(await screen.findByRole("button", { name: "View invitation from Iron House" }));
    await fireEvent.press(screen.getByRole("button", { name: "Join Iron House" }));
    expect(await screen.findByText("You’re a member of Iron House.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    await openWhatToEat();
    await waitFor(() => {
      expect(asks(s, "/v1/nutrition/diet-plan")).toBeGreaterThan(0);
    });
    expect(screen.queryAllByTestId(/^pro-teaser-/)).toEqual([]);
  });

  it("WORST THING: a server that does not say (one from before this) never shows the look to somebody who pays", async () => {
    const s = server({ pro: true }, {
      "/v1/entitlements/me": () => ({ status: 200, body: { entitlements: { exercises: { mode: "all" }, history_days: -1 }, source: "own_subscription" } }),
    });
    await open(s);
    await openWhatToEat();
    await waitFor(() => {
      expect(asks(s, "/v1/nutrition/diet-plan")).toBeGreaterThan(0);
    });
    expect(screen.queryAllByTestId(/^pro-teaser-/)).toEqual([]);
  });
});

describe("a free person", () => {
  it("sees each paid box as a look under KWAZO Pro, in its own place, and the phone asks for none of it", async () => {
    const s = server({ pro: false });
    await open(s);
    // The Dashboard's Recommended For You: the box and its kinds stay; the meal plan is the look.
    const recommended = await screen.findByTestId("recommended-box");
    expect(await within(recommended).findByTestId("pro-teaser-eat")).toBeTruthy();
    expect(within(recommended).getByText("Recommended For You")).toBeTruthy();
    expect(within(recommended).getByText(PRO_LINES.eat)).toBeTruthy();
    // Food's What to eat: KWAZO Pro, Kd's own line and the button.
    await openWhatToEat();
    const eat = await screen.findByTestId("pro-teaser-eat");
    expect(within(eat).getByText("KWAZO Pro")).toBeTruthy();
    expect(within(eat).getByRole("button", { name: SEE_PRO })).toBeTruthy();
    // The example's foods are a look only: a screen reader hears KWAZO Pro, the line and the button.
    expect(within(eat).queryByText("Quinoa (cooked)")).toBeNull();
    expect(within(eat).getByText("Quinoa (cooked)", { includeHiddenElements: true })).toBeTruthy();
    // Progress's predictions.
    await openTab("Me");
    await fireEvent.press(await screen.findByRole("button", { name: "Progress" }));
    expect(await screen.findByTestId("pro-teaser-predictions")).toBeTruthy();
    expect(screen.getByText(PRO_LINES.predictions)).toBeTruthy();
    expect(paidAsked(s)).toEqual([]);
  });

  it("in the moment before the server says what their plan is, the phone asks for none of it, nor shows the look", async () => {
    let answer: (reply: Reply) => void = () => undefined;
    const s = server({ pro: false }, {
      "/v1/entitlements/me": () =>
        new Promise<Reply>((resolve) => {
          answer = resolve;
        }),
    });
    await open(s);
    await openWhatToEat();
    await openTab("Me");
    await fireEvent.press(await screen.findByRole("button", { name: "Progress" }));
    await openTab("Food");
    expect(paidAsked(s)).toEqual([]);
    expect(screen.queryAllByTestId(/^pro-teaser-/)).toEqual([]);
    answer({ status: 200, body: { entitlements: { pro_features: false }, source: "free" } });
    expect(await screen.findByTestId("pro-teaser-eat")).toBeTruthy();
    expect(paidAsked(s)).toEqual([]);
  });

  it("My own daily numbers are a look; the app's plan is still theirs to pick", async () => {
    const s = server({ pro: false });
    await open(s);
    await openTab("Food");
    await fireEvent.press(await screen.findByLabelText("Change your daily numbers"));
    await fireEvent.press(await screen.findByText("My own"));
    expect(await screen.findByTestId("pro-teaser-ownNumbers")).toBeTruthy();
    expect(screen.getByText(PRO_LINES.ownNumbers)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Use my numbers" })).toBeNull();
    await fireEvent.press(screen.getByText("App’s plan"));
    expect(screen.queryByTestId("pro-teaser-ownNumbers")).toBeNull();
    expect(screen.getByRole("button", { name: "Use the app’s plan" })).toBeTruthy();
    expect(s.asked.filter((a) => a.path === "/v1/nutrition/targets" && a.method === "PUT")).toEqual([]);
  });

  it("the run plan: the server's answer gives the look on Running and the Dashboard; Safe mode comes first", async () => {
    const world: World = { pro: false };
    const s = server(world);
    await open(s);
    await fireEvent.press(await screen.findByRole("radio", { name: "Running" }));
    const recommended = await screen.findByTestId("recommended-box");
    expect(await within(recommended).findByTestId("pro-teaser-runPlan")).toBeTruthy();
    await openTab("Workout");
    await fireEvent.press(await screen.findByRole("button", { name: "Running" }));
    const box = await screen.findByTestId("run-plan-box");
    expect(within(box).getByText("Training plan")).toBeTruthy();
    expect(within(box).getByTestId("pro-teaser-runPlan")).toBeTruthy();
    expect(within(box).getByText(PRO_LINES.runPlan)).toBeTruthy();
    expect(within(box).queryByText("View plan")).toBeNull();
    // In Safe mode the server says Safe mode, never the lock: nobody is asked to pay for a plan they cannot run.
    world.runPlan = runPlanNone("safe_mode");
    await openTab("Dashboard");
    await openTab("Workout");
    await waitFor(() => {
      expect(screen.queryByTestId("pro-teaser-runPlan")).toBeNull();
    });
  });

  it("a read the server refuses as KWAZO Pro's reads the person's plan again, and the look comes", async () => {
    const world: World = { pro: true };
    const s = server(world);
    await open(s);
    await openWhatToEat();
    await waitFor(() => {
      expect(asks(s, "/v1/nutrition/suggestions")).toBeGreaterThan(0);
    });
    const before = asks(s, "/v1/entitlements/me");
    // His plan ends while the app is open: the next read of his ideas is refused.
    world.pro = false;
    await openTab("Dashboard");
    await openTab("Food");
    await waitFor(() => {
      expect(asks(s, "/v1/entitlements/me")).toBeGreaterThan(before);
    });
    expect(await screen.findByTestId("pro-teaser-eat")).toBeTruthy();
  });
});

// ROADMAP Stage 5 21o (Kd, 2026-12-29: "in see kwazo pro there is something as EXAMPLE that is not needed to write"). The mark
// was what told a look from the person's own, so with it gone nothing in a look may read as theirs.
describe("with no EXAMPLE on it, a look never reads as the person's own", () => {
  /** Every word and number drawn in a look, those a screen reader is never told included. */
  const drawnIn = (testID: string): string[] => within(screen.getByTestId(testID)).queryAllByText(/./, { includeHiddenElements: true }).map((one) => [one.props.children as unknown].flat(3).join(""));
  /** The foods the law names on a label (the nine of the US, the fourteen of the EU), and oats, sold as gluten. */
  const NAMED_ON_LABELS = /milk|yogh?urt|cheese|butter|whey|egg|fish|salmon|tuna|shrimp|prawn|crab|lobster|squid|mussel|oyster|nut|almond|cashew|pecan|pistachio|peanut|soy|tofu|wheat|bread|barley|rye|oat|gluten|sesame|tahini|celery|mustard|lupin|sulphite|sulfite/i;

  it("WORST THING: the sample meal has no food an allergy law names, so nobody can take a peanut for their own plan", async () => {
    const s = server({ pro: false });
    await open(s);
    await openWhatToEat();
    await screen.findByTestId("pro-teaser-eat");
    const words = drawnIn("pro-teaser-eat");
    expect(words).toContain("Quinoa (cooked)");
    expect(words.filter((w) => NAMED_ON_LABELS.test(w))).toEqual([]);
  });

  it("all eight looks: the word EXAMPLE is on none of them", async () => {
    const s = server({ pro: false });
    await open(s);
    // The word alone, as the mark had it: the person's own address on Me is at example.com.
    const marks = () => screen.queryAllByText(/^\s*example\s*$/i, { includeHiddenElements: true }).length;
    await screen.findByTestId("pro-teaser-eat");
    expect(marks()).toBe(0);
    await fireEvent.press(await screen.findByRole("radio", { name: "Running" }));
    await screen.findByTestId("pro-teaser-runPlan");
    expect(marks()).toBe(0);
    await openTab("Workout");
    await fireEvent.press(await screen.findByRole("button", { name: "Running" }));
    await screen.findByTestId("run-plan-box");
    expect(marks()).toBe(0);
    await openTab("Food");
    await fireEvent.press(await screen.findByLabelText("Change your daily numbers"));
    await fireEvent.press(await screen.findByText("My own"));
    await screen.findByTestId("pro-teaser-ownNumbers");
    expect(marks()).toBe(0);
    await screen.unmount();

    // What to eat, then Progress.
    await open(s);
    await openWhatToEat();
    await screen.findByTestId("pro-teaser-eat");
    expect(marks()).toBe(0);
    await openTab("Me");
    await fireEvent.press(await screen.findByRole("button", { name: "Progress" }));
    await screen.findByTestId("pro-teaser-predictions");
    expect(marks()).toBe(0);
    await screen.unmount();

    // The Nutrients page and a run's pace.
    const free = jest.spyOn(ProState, "useProState").mockReturnValue({ now: "free", pastDays: null, pastFrom: null, pastHeard: null, again: () => undefined, open: () => undefined, waiting: false, setWaiting: () => undefined });
    await render(<Nutrients items={[]} daily={null} />);
    free.mockRestore();
    expect(screen.getByTestId("pro-teaser-nutrients")).toBeTruthy();
    expect(marks()).toBe(0);
    await screen.unmount();
    await render(<PaceCard paceLine={[]} hillLine={[]} distanceM={5200} movingS={1560} units="metric" locked />);
    expect(screen.getByTestId("pro-teaser-pace")).toBeTruthy();
    expect(marks()).toBe(0);
  });

  // 21o's review, L4: a free person has no plan, so no look calls one theirs, nor counts its calories for them.
  it("the sample plans are named for what they are, never as the person's own, and the meal has no calories", async () => {
    const s = server({ pro: false });
    await open(s);
    await screen.findByTestId("pro-teaser-eat");
    const meal = drawnIn("pro-teaser-eat");
    expect(meal).toContain("Meal plan");
    expect(meal.filter((w) => /your plan|picked for you|kcal|calorie|protein|carbs/i.test(w))).toEqual([]);
    await fireEvent.press(await screen.findByRole("radio", { name: "Running" }));
    await screen.findByTestId("pro-teaser-runPlan");
    const run = drawnIn("pro-teaser-runPlan");
    expect(run).toContain("Run plan");
    expect(run.filter((w) => /your plan|picked for you|today/i.test(w))).toEqual([]);
  });

  it("daily numbers, nutrients, predictions and a pace show no number, and no day trained or time of day as theirs", async () => {
    const s = server({ pro: false });
    await open(s);
    await openTab("Food");
    await fireEvent.press(await screen.findByLabelText("Change your daily numbers"));
    await fireEvent.press(await screen.findByText("My own"));
    const own = within(await screen.findByTestId("pro-teaser-ownNumbers"));
    expect(own.getAllByLabelText(/./, { includeHiddenElements: true }).map((one) => one.props.value as unknown).filter((v) => typeof v === "string" && v !== "")).toEqual([]);
    expect(drawnIn("pro-teaser-ownNumbers").filter((w) => /\d/.test(w))).toEqual([]);
    await screen.unmount();

    await open(s);
    await openTab("Me");
    await fireEvent.press(await screen.findByRole("button", { name: "Progress" }));
    await screen.findByTestId("pro-teaser-predictions");
    expect(drawnIn("pro-teaser-predictions")).toContain("Next 7 days");
    expect(drawnIn("pro-teaser-predictions").filter((w) => /\d/.test(w.replace("Next 7 days", "")) || /morning|afternoon|evening|night|steady|on track/i.test(w))).toEqual([]);
    await screen.unmount();

    const free = jest.spyOn(ProState, "useProState").mockReturnValue({ now: "free", pastDays: null, pastFrom: null, pastHeard: null, again: () => undefined, open: () => undefined, waiting: false, setWaiting: () => undefined });
    await render(<Nutrients items={[]} daily={null} />);
    free.mockRestore();
    expect(drawnIn("pro-teaser-nutrients")).toContain("Fibre");
    expect(drawnIn("pro-teaser-nutrients").filter((w) => /\d|recommended|limit|no data/i.test(w))).toEqual([]);
    await screen.unmount();

    await render(<PaceCard paceLine={[]} hillLine={[]} distanceM={5200} movingS={1560} units="metric" locked />);
    expect(drawnIn("pro-teaser-pace").filter((w) => /\d+:\d\d/.test(w))).toEqual([]);
  });

  it("the sample training plan is one not begun: week 1, and no run ticked as done", async () => {
    const s = server({ pro: false });
    await open(s);
    await openTab("Workout");
    await fireEvent.press(await screen.findByRole("button", { name: "Running" }));
    const box = within(await screen.findByTestId("run-plan-box"));
    expect(box.getByText("10K plan · Week 1 · 20 km", { includeHiddenElements: true })).toBeTruthy();
    expect(box.queryAllByLabelText(/run done/, { includeHiddenElements: true })).toEqual([]);
    expect(box.getAllByLabelText(/run planned/, { includeHiddenElements: true })).toHaveLength(4);
  });
});

describe("a run's pace chart", () => {
  it("locked: the example's line alone under KWAZO Pro, with no pace of the run's; not locked: the run's own chart", async () => {
    const line = Array.from({ length: 40 }, (_, i) => 320 + (i % 5) * 4);
    await render(<PaceCard paceLine={[]} hillLine={[]} distanceM={5200} movingS={1560} units="metric" locked />);
    expect(screen.getByTestId("pro-teaser-pace")).toBeTruthy();
    expect(screen.getByText(PRO_LINES.pace)).toBeTruthy();
    expect(screen.queryByText("Avg pace", { includeHiddenElements: true })).toBeNull();
    expect(screen.queryByText("4:30", { includeHiddenElements: true })).toBeNull();
    await render(<PaceCard paceLine={line} hillLine={[]} distanceM={5200} movingS={1560} units="metric" />);
    expect(screen.queryByTestId("pro-teaser-pace")).toBeNull();
    expect(screen.getByText("Avg pace")).toBeTruthy();
  });
});
