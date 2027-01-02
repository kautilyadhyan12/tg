import { fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { Platform } from "react-native";
import { deleteWarningUnread, proStoreWords, type Seller } from "../../src/purchases/words";
import { App } from "../../src/App";
import type { BuyAnswer, Interval, PricesAnswer, PurchaseStore, RestoreAnswer } from "../../src/purchases/port";
import { PRO_WORDS } from "../../src/screens/pro/ProPage";
import type { Ask } from "../../src/session/calls";
import { RAVI, fakeServer, kept, memoryStore, tokens, type Reply, type Route } from "../kit";

// KWAZO Pro on the phone (ROADMAP Stage 5 21e-ii; Kd's drawing of 2026-12-13): Settings' Subscription part, the page with
// Monthly and Yearly, Continue through the store, Restore purchases, and the warning in Delete account. The store is a
// stand-in that keeps every call; the server is the kit's.
//
// THE WORST THING: Ravi pays and the app tells him he has KWAZO Pro when the server does not hold it (or tells him he does
// not when it does), or the store is asked to buy for anybody but him. The first three tests are those.

const extra = { copyName: "Feature 1", apiUrl: "http://localhost:3000" };
const noWait = () => Promise.resolve();
const ok = (body: unknown) => (): Reply => ({ status: 200, body });
const END = "2027-12-13T12:00:00.000Z";
const FREE = { own: null, businesses: [] };
const PRO_YEARLY = { own: { interval: "year", from: "google_play", status: "active", renews: true, periodEnd: END }, businesses: [] };
const PRO_MONTHLY_APPLE = { own: { interval: "month", from: "app_store", status: "active", renews: true, periodEnd: END }, businesses: [] };
/** The words that name the store: Google Play's on Android, the App Store's on an iPhone (41l). */
const PLAY = proStoreWords("google_play");
const APPLE = proStoreWords("app_store");
const PRICES: PricesAnswer = {
  kind: "ok",
  monthly: { interval: "month", price: 7.99, priceText: "$7.99", perMonthText: null },
  yearly: { interval: "year", price: 69.99, priceText: "$69.99", perMonthText: "$5.83" },
};

function fakeStore(answers: { prices?: PricesAnswer; buy?: BuyAnswer; restore?: RestoreAnswer } = {}, seller: Seller = "google_play"): PurchaseStore & { calls: string[] } {
  const calls: string[] = [];
  return {
    name: seller === "app_store" ? "the App Store" : "Google Play",
    seller,
    test: false,
    calls,
    prepare: (userId: string) => {
      calls.push(`prepare ${userId}`);
      return Promise.resolve(true);
    },
    prices: (userId: string) => {
      calls.push(`prices ${userId}`);
      return Promise.resolve(answers.prices ?? PRICES);
    },
    buy: (userId: string, interval: Interval) => {
      calls.push(`buy ${userId} ${interval}`);
      return Promise.resolve(answers.buy ?? { kind: "bought" });
    },
    restore: (userId: string) => {
      calls.push(`restore ${userId}`);
      return Promise.resolve(answers.restore ?? { kind: "restored" });
    },
    packPrice: () => Promise.resolve({ kind: "none" }),
    buyPack: () => Promise.resolve({ kind: "failed" }),
  };
}

async function openSettings(ask: Ask, purchases: PurchaseStore | null) {
  await render(<App extra={extra} ask={ask} store={memoryStore(kept(1))} wait={noWait} purchases={purchases} />);
  const tab = (await screen.findAllByRole("tab"))[4];
  if (tab === undefined) throw new Error("no fifth tab");
  await fireEvent.press(tab);
  await fireEvent.press(await screen.findByLabelText("Settings"));
}
const routes = (over: Record<string, Route> = {}): Record<string, Route> => ({ "/v1/auth/refresh": ok({ tokens: tokens(2) }), ...over });
const planRow = async () => within(await screen.findByTestId("subscription-plan"));
/** The one a finger reaches: Settings stays drawn under the page, and the page under its box, so the last drawn is on top. */
const onTop = (label: string) => {
  const all = screen.getAllByLabelText(label);
  const top = all[all.length - 1];
  if (top === undefined) throw new Error(`no ${label}`);
  return top;
};

async function openPro() {
  await fireEvent.press(await screen.findByLabelText("See KWAZO Pro"));
  await screen.findByTestId("pro-page");
}

describe("KWAZO Pro (the worst thing: the app says Pro the server does not hold, or buys for somebody else)", () => {
  it("WORST THING: the store's word is not enough: 'You have KWAZO Pro' waits for the server", async () => {
    let checks = 0;
    const server = fakeServer(
      routes({
        "/v1/subscription": ok(FREE),
        "/v1/subscription/check": () => {
          checks += 1;
          return { status: 200, body: checks === 1 ? { view: FREE, read: "pending" } : { view: PRO_YEARLY, read: "read" } };
        },
      }),
    );
    await openSettings(server.ask, fakeStore());
    await openPro();
    await fireEvent.press(await screen.findByTestId("pro-choice-yearly"));
    await fireEvent.press(screen.getByLabelText("Continue · $69.99 a year"));
    expect(await screen.findByText(PLAY.receivedText)).toBeTruthy();
    expect(screen.queryByText(PRO_WORDS.haveTitle)).toBeNull();
    await fireEvent.press(onTop(PRO_WORDS.checkAgain));
    // In the box, and on the page behind it, which now reads the server's answer.
    expect((await screen.findAllByText("Yearly. Renews on 13 Dec 2027.")).length).toBe(2);
    expect(screen.getAllByText(PRO_WORDS.haveTitle).length).toBeGreaterThan(0);
    await fireEvent.press(screen.getByLabelText("Done"));
    // Settings says it at once, from the server's own answer.
    await waitFor(async () => {
      expect((await planRow()).getByText("KWAZO Pro · Yearly")).toBeTruthy();
    });
    expect(server.asked.filter((a) => a.path === "/v1/subscription/check").map((a) => a.method)).toEqual(["POST", "POST"]);
  });

  it("WORST THING: everything the store is asked is for Ravi, signed in now, by his own id", async () => {
    const store = fakeStore();
    const server = fakeServer(routes({ "/v1/subscription": ok(FREE), "/v1/subscription/check": ok({ view: PRO_YEARLY, read: "read" }) }));
    await openSettings(server.ask, store);
    // Never opened KWAZO Pro on this phone: nothing was asked of the store as the app started.
    expect(store.calls).toEqual([]);
    await openPro();
    await fireEvent.press(await screen.findByTestId("pro-choice-monthly"));
    await fireEvent.press(screen.getByLabelText("Continue · $7.99 a month"));
    await screen.findAllByText("Yearly. Renews on 13 Dec 2027.");
    expect(store.calls).toEqual([`prepare ${RAVI.id}`, `prices ${RAVI.id}`, `buy ${RAVI.id} month`]);
    // The server is asked with nothing that could name anybody else.
    expect(server.asked.filter((a) => a.path === "/v1/subscription/check").map((a) => a.body)).toEqual([{}]);
  });

  it("WORST THING: a server that says Pro is shown as Pro, never offered for sale again", async () => {
    const store = fakeStore();
    const server = fakeServer(routes({ "/v1/subscription": ok(PRO_YEARLY) }));
    await openSettings(server.ask, store);
    const row = await planRow();
    expect(row.getByText("KWAZO Pro · Yearly")).toBeTruthy();
    expect(screen.getByText("13 Dec 2027")).toBeTruthy();
    expect(screen.getByLabelText("Manage in Google Play")).toBeTruthy();
    expect(screen.queryByLabelText("See KWAZO Pro")).toBeNull();
    expect(store.calls).toEqual([]);
  });

  it("opens with nothing picked; the tapped one lights up and Continue says its price", async () => {
    const server = fakeServer(routes({ "/v1/subscription": ok(FREE) }));
    await openSettings(server.ask, fakeStore());
    await openPro();
    for (const words of [
      "AI-powered exercise form analysis for every workout",
      "Personalized running plans, pace analysis, and race predictions",
      "Up to 15 meal photo scans per day",
      "Personalized meal plans and meal recommendations",
      "Personalized daily goals and comprehensive nutrient tracking",
      "Save up to 50 workouts",
      "Comprehensive workout history",
    ]) {
      // Each line read whole, as a screen reader says it; drawn as its first words in bold and the rest under them.
      expect(screen.getByLabelText(words)).toBeTruthy();
    }
    expect(screen.getByText("AI-powered exercise form analysis")).toBeTruthy();
    expect(screen.getByText("for every workout")).toBeTruthy();
    expect(await screen.findByText(PRO_WORDS.pick)).toBeTruthy();
    expect(screen.getByText("SAVE 27%")).toBeTruthy();
    expect(screen.getByText("a year · $5.83 a month")).toBeTruthy();
    const yearly = screen.getByTestId("pro-choice-yearly");
    const monthly = screen.getByTestId("pro-choice-monthly");
    expect(yearly.props.accessibilityState).toMatchObject({ checked: false });
    expect(monthly.props.accessibilityState).toMatchObject({ checked: false });
    expect(screen.getByLabelText("Continue").props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(yearly);
    expect(screen.getByTestId("pro-choice-yearly").props.accessibilityState).toMatchObject({ checked: true });
    expect(screen.getByLabelText("Continue · $69.99 a year")).toBeTruthy();
    expect(screen.queryByText(PRO_WORDS.pick)).toBeNull();
    await fireEvent.press(monthly);
    expect(screen.getByTestId("pro-choice-yearly").props.accessibilityState).toMatchObject({ checked: false });
    expect(screen.getByLabelText("Continue · $7.99 a month")).toBeTruthy();
  });

  it("paid, and the box closed early (Kd's click-through): the page and Settings keep saying it, with Check again", async () => {
    let checks = 0;
    const server = fakeServer(
      routes({
        "/v1/subscription": ok(FREE),
        "/v1/subscription/check": () => {
          checks += 1;
          return { status: 200, body: checks < 2 ? { view: FREE, read: "pending" } : { view: PRO_YEARLY, read: "read" } };
        },
      }),
    );
    await openSettings(server.ask, fakeStore());
    await openPro();
    await fireEvent.press(await screen.findByTestId("pro-choice-yearly"));
    await fireEvent.press(screen.getByLabelText("Continue · $69.99 a year"));
    await screen.findByText(PLAY.receivedText);
    // Closed without Check again: the page says it where Continue was, with Check again in its place.
    await fireEvent.press(within(screen.getByTestId("pro-received")).getByLabelText("Close"));
    await waitFor(() => { expect(screen.queryByLabelText("Continue · $69.99 a year")).toBeNull(); });
    expect(screen.getByText(PLAY.receivedText)).toBeTruthy();
    // The page's, and Settings' under it.
    expect(screen.getAllByLabelText(PRO_WORDS.checkAgain)).toHaveLength(2);
    // Closed the page: Settings says it, with Check again, and no way to buy it twice.
    await fireEvent.press(screen.getByTestId("close-KWAZO Pro"));
    await waitFor(() => { expect(screen.queryByTestId("pro-page")).toBeNull(); });
    expect(await screen.findByText("Payment received. KWAZO Pro can take a minute to show here.")).toBeTruthy();
    expect(screen.queryByLabelText("See KWAZO Pro")).toBeNull();
    await fireEvent.press(onTop("Check again"));
    await waitFor(async () => {
      expect((await planRow()).getByText("KWAZO Pro · Yearly")).toBeTruthy();
    });
    expect(screen.queryByText("Payment received. KWAZO Pro can take a minute to show here.")).toBeNull();
  });

  it("a member of a business sees only that it is included: no KWAZO Pro, no scans", async () => {
    const server = fakeServer(routes({ "/v1/subscription": ok({ own: null, businesses: [{ id: "11111111-1111-4111-8111-111111111111", name: "Iron Temple" }] }) }));
    await openSettings(server.ask, fakeStore());
    expect((await planRow()).getByText("Included with Iron Temple")).toBeTruthy();
    expect(screen.queryByLabelText("See KWAZO Pro")).toBeNull();
    expect(screen.queryByText(/scan/)).toBeNull();
  });

  it("Restore purchases with nothing to restore says so where it was pressed", async () => {
    const server = fakeServer(routes({ "/v1/subscription": ok(FREE), "/v1/subscription/check": ok({ view: FREE, read: "read" }) }));
    const store = fakeStore();
    await openSettings(server.ask, store);
    await openPro();
    await screen.findByText(PRO_WORDS.pick);
    await fireEvent.press(screen.getByLabelText(PRO_WORDS.restore));
    expect(await screen.findByText(PLAY.restoredNone)).toBeTruthy();
    expect(store.calls).toContain(`restore ${RAVI.id}`);
  });

  const buys: [string, BuyAnswer, string | null][] = [
    ["cancelled in Google's box: nothing said", { kind: "cancelled" }, null],
    ["Google waits for a cash or bank payment", { kind: "pending" }, PLAY.pendingText],
    ["already on this Google account", { kind: "already" }, PLAY.already],
    ["offline", { kind: "offline" }, PRO_WORDS.offline],
    ["any other failure", { kind: "failed" }, PRO_WORDS.buyFailed],
  ];
  it.each(buys)("%s", async (_name, buy, said) => {
    const server = fakeServer(routes({ "/v1/subscription": ok(FREE) }));
    await openSettings(server.ask, fakeStore({ buy }));
    await openPro();
    await fireEvent.press(await screen.findByTestId("pro-choice-yearly"));
    await fireEvent.press(screen.getByLabelText("Continue · $69.99 a year"));
    if (said !== null) expect(await screen.findByText(said)).toBeTruthy();
    else await waitFor(() => { expect(screen.getByLabelText("Continue · $69.99 a year").props.accessibilityState).not.toMatchObject({ busy: true }); });
    expect(screen.queryByText(PRO_WORDS.haveTitle)).toBeNull();
    expect(server.asked.filter((a) => a.path === "/v1/subscription/check")).toEqual([]);
  });

  it("round one's L6: a test copy's purchase is called a test, and never 'Google Play has your payment'", async () => {
    const server = fakeServer(routes({ "/v1/subscription": ok(FREE), "/v1/subscription/check": ok({ view: FREE, read: "read" }) }));
    await openSettings(server.ask, { ...fakeStore(), name: "the Test Store", test: true });
    await openPro();
    await fireEvent.press(await screen.findByTestId("pro-choice-yearly"));
    await fireEvent.press(screen.getByLabelText("Continue · $69.99 a year"));
    expect(await screen.findByText(PRO_WORDS.testText)).toBeTruthy();
    expect(screen.getByText(PRO_WORDS.testTitle)).toBeTruthy();
    expect(screen.queryByText(PLAY.receivedText)).toBeNull();
  });

  it("no store on this phone: the page says so, and offers nothing to buy", async () => {
    const server = fakeServer(routes({ "/v1/subscription": ok(FREE) }));
    await openSettings(server.ask, null);
    await openPro();
    expect(screen.getByText(PRO_WORDS.none)).toBeTruthy();
    expect(screen.queryByLabelText("Continue")).toBeNull();
    expect(screen.queryByLabelText(PRO_WORDS.restore)).toBeNull();
  });

  it("prices that do not come: offline, with Try again", async () => {
    const server = fakeServer(routes({ "/v1/subscription": ok(FREE) }));
    const store = fakeStore({ prices: { kind: "offline" } });
    await openSettings(server.ask, store);
    await openPro();
    expect(await screen.findByText(PRO_WORDS.offline)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(PRO_WORDS.tryAgain));
    await waitFor(() => { expect(store.calls.filter((c) => c.startsWith("prices"))).toHaveLength(2); });
  });
});

// 41l: the same page on an iPhone sells through the App Store, in its own words. The worst thing is the same as on Android:
// Ravi pays Apple and the app says he has KWAZO Pro before the server holds it, or never says so when it does.
describe("KWAZO Pro on an iPhone, through the App Store (41l)", () => {
  it("WORST THING: Ravi pays Apple: 'The App Store has your payment' until the server holds it, then KWAZO Pro, managed in the App Store", async () => {
    let checks = 0;
    const server = fakeServer(
      routes({
        "/v1/subscription": ok(FREE),
        "/v1/subscription/check": () => {
          checks += 1;
          return { status: 200, body: checks === 1 ? { view: FREE, read: "pending" } : { view: PRO_MONTHLY_APPLE, read: "read" } };
        },
      }),
    );
    const store = fakeStore({}, "app_store");
    await openSettings(server.ask, store);
    await openPro();
    expect(await screen.findByText("Renews by itself until you cancel it in the App Store.", { exact: false })).toBeTruthy();
    await fireEvent.press(await screen.findByTestId("pro-choice-monthly"));
    await fireEvent.press(screen.getByLabelText("Continue · $7.99 a month"));
    expect(await screen.findByText(APPLE.receivedText)).toBeTruthy();
    expect(screen.queryByText(PLAY.receivedText)).toBeNull();
    expect(screen.queryByText(PRO_WORDS.haveTitle)).toBeNull();
    await fireEvent.press(onTop(PRO_WORDS.checkAgain));
    expect((await screen.findAllByText("Monthly. Renews on 13 Dec 2027.")).length).toBe(2);
    await fireEvent.press(screen.getByLabelText("Done"));
    await waitFor(async () => {
      expect((await planRow()).getByText("KWAZO Pro · Monthly")).toBeTruthy();
    });
    // The page leaves once its box has (41p), and Settings' own Manage is the one left.
    await waitFor(() => { expect(screen.getByLabelText("Manage in the App Store")).toBeTruthy(); }, { timeout: 3000 });
    expect(store.calls).toEqual([`prepare ${RAVI.id}`, `prices ${RAVI.id}`, `buy ${RAVI.id} month`]);
  });

  it("Restore purchases with nothing to restore names the Apple Account", async () => {
    const server = fakeServer(routes({ "/v1/subscription": ok(FREE), "/v1/subscription/check": ok({ view: FREE, read: "read" }) }));
    await openSettings(server.ask, fakeStore({}, "app_store"));
    await openPro();
    await screen.findByText(PRO_WORDS.pick);
    await fireEvent.press(screen.getByLabelText(PRO_WORDS.restore));
    expect(await screen.findByText(APPLE.restoredNone)).toBeTruthy();
  });

  const appleBuys: [string, BuyAnswer, string][] = [
    ["Ask to Buy: waiting for approval", { kind: "pending" }, APPLE.pendingText],
    ["this Apple Account already has it", { kind: "already" }, APPLE.already],
    ["purchases switched off on the iPhone", { kind: "not_allowed" }, PRO_WORDS.notAllowed],
  ];
  it.each(appleBuys)("%s", async (_name, buy, said) => {
    const server = fakeServer(routes({ "/v1/subscription": ok(FREE) }));
    await openSettings(server.ask, fakeStore({ buy }, "app_store"));
    await openPro();
    await fireEvent.press(await screen.findByTestId("pro-choice-yearly"));
    await fireEvent.press(screen.getByLabelText("Continue · $69.99 a year"));
    expect(await screen.findByText(said)).toBeTruthy();
    expect(screen.queryByText(/Google Play/)).toBeNull();
    expect(server.asked.filter((a) => a.path === "/v1/subscription/check")).toEqual([]);
  });

  it("a plan bought on Android, read on an iPhone: KWAZO Pro, managed in Google Play, never sold again", async () => {
    const store = fakeStore({}, "app_store");
    const server = fakeServer(routes({ "/v1/subscription": ok(PRO_YEARLY) }));
    await openSettings(server.ask, store);
    expect((await planRow()).getByText("KWAZO Pro · Yearly")).toBeTruthy();
    expect(screen.getByLabelText("Manage in Google Play")).toBeTruthy();
    expect(screen.queryByLabelText("See KWAZO Pro")).toBeNull();
    expect(store.calls).toEqual([]);
  });
});

// The app's own store (41l; round one's tests that stayed green): no store handed in, so the app makes its own from the
// copy's RevenueCat key, as a built app does. RevenueCat's package is jest's stand-in (test/screens/setup.js), given here
// what this needs: who it holds, and the two prices.
describe("the app's own store, by its key, on each phone (41l)", () => {
  const purchases = jest.requireMock<{ default: Record<string, unknown> }>("react-native-purchases").default;
  const configured: string[] = [];
  let held = "";
  /** The id the server made for Ravi at RevenueCat alone, never his KWAZO id (21e-v). */
  const RAVI_STORE = "7a1b2c3d-4b5c-4d6e-8f70-81a2b3c4d5e6";
  const pkg = (identifier: string, price: number, priceString: string, pricePerMonthString: string) => ({ identifier, product: { price, priceString, pricePerMonthString } });
  beforeEach(() => {
    configured.length = 0;
    held = "";
    Object.assign(purchases, {
      configure: (c: { apiKey: string; appUserID: string }) => {
        configured.push(`${c.apiKey} ${c.appUserID}`);
        held = c.appUserID;
      },
      getAppUserID: () => Promise.resolve(held),
      getOfferings: () => Promise.resolve({ current: { monthly: pkg("$rc_monthly", 7.99, "$7.99", "$7.99"), annual: pkg("$rc_annual", 69.99, "$69.99", "$5.83") } }),
    });
  });

  async function openProWithKey(purchasesKey: string) {
    const server = fakeServer(routes({ "/v1/subscription": ok(FREE), "/v1/subscription/store-id": ok({ storeId: RAVI_STORE }) }));
    await render(<App extra={{ ...extra, purchasesKey }} ask={server.ask} store={memoryStore(kept(1))} wait={noWait} />);
    const tab = (await screen.findAllByRole("tab"))[4];
    if (tab === undefined) throw new Error("no fifth tab");
    await fireEvent.press(tab);
    await fireEvent.press(await screen.findByLabelText("Settings"));
    await openPro();
  }

  it("WORST THING: an iPhone with the App Store's key sells through the App Store, started for Ravi alone", async () => {
    expect(Platform.OS).toBe("ios");
    await openProWithKey("appl_KeyForTheSuite01");
    expect(await screen.findByText("Renews by itself until you cancel it in the App Store.", { exact: false })).toBeTruthy();
    expect(screen.getByTestId("pro-choice-monthly")).toBeTruthy();
    expect(configured).toEqual([`appl_KeyForTheSuite01 ${RAVI_STORE}`]);
  });

  it("an iPhone with Google Play's key sells nothing, and never starts RevenueCat", async () => {
    await openProWithKey("goog_KeyForTheSuite01");
    expect(await screen.findByText(PRO_WORDS.none)).toBeTruthy();
    expect(screen.queryByTestId("pro-choice-monthly")).toBeNull();
    expect(configured).toEqual([]);
  });

  it("Android with Google Play's key sells through Google Play", async () => {
    const was = Platform.OS;
    Object.defineProperty(Platform, "OS", { value: "android", configurable: true });
    try {
      await openProWithKey("goog_KeyForTheSuite01");
      expect(await screen.findByText("Renews by itself until you cancel it in Google Play.", { exact: false })).toBeTruthy();
      expect(configured).toEqual([`goog_KeyForTheSuite01 ${RAVI_STORE}`]);
    } finally {
      Object.defineProperty(Platform, "OS", { value: was, configurable: true });
    }
  });
});

describe("Delete account with KWAZO Pro", () => {
  const openDelete = async (subscription: unknown) => {
    const server = fakeServer(routes({ "/v1/subscription": ok(subscription) }));
    await openSettings(server.ask, fakeStore());
    await planRow();
    await fireEvent.press(await screen.findByLabelText("Delete account"));
    await screen.findByLabelText("Email me a code");
  };

  it("a plan that renews: the box says Google Play keeps charging, with the way to cancel it there", async () => {
    await openDelete(PRO_YEARLY);
    expect(screen.getByText("Deleting your account doesn’t cancel KWAZO Pro. Google Play keeps charging you until you cancel it there.")).toBeTruthy();
    expect(screen.getByLabelText("Cancel in Google Play")).toBeTruthy();
  });

  it("round one's H1: the plan could not be read: the box warns everybody, with the way to the phone's store", async () => {
    const server = fakeServer(routes({ "/v1/subscription": () => ({ status: 500, body: { error: "internal", message: "x" } }) }));
    await openSettings(server.ask, fakeStore());
    await screen.findByText("Couldn’t load your subscription.");
    await fireEvent.press(await screen.findByLabelText("Delete account"));
    await screen.findByLabelText("Email me a code");
    // This phone's own store: Google Play on Android, the App Store on an iPhone.
    const unread = deleteWarningUnread(Platform.OS);
    expect(unread.words).toMatch(/^If you pay for KWAZO Pro in (Google Play|the App Store), deleting your account doesn’t cancel it./);
    expect(screen.getByText(unread.words)).toBeTruthy();
    expect(screen.getByLabelText(unread.label)).toBeTruthy();
  });

  it("round one's H1: a plan bought since Settings opened: the box reads it again, and warns", async () => {
    let reads = 0;
    const server = fakeServer(
      routes({
        "/v1/subscription": () => {
          reads += 1;
          return { status: 200, body: reads === 1 ? FREE : PRO_YEARLY };
        },
      }),
    );
    await openSettings(server.ask, fakeStore());
    expect((await planRow()).getByText("Free")).toBeTruthy();
    await fireEvent.press(await screen.findByLabelText("Delete account"));
    expect(await screen.findByText("Deleting your account doesn’t cancel KWAZO Pro. Google Play keeps charging you until you cancel it there.")).toBeTruthy();
  });

  it("a plan already cancelled, or none: no warning", async () => {
    await openDelete({ ...PRO_YEARLY, own: { ...PRO_YEARLY.own, renews: false } });
    expect(screen.queryByTestId("delete-store-plan")).toBeNull();
  });
});
