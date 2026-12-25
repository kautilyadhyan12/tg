// Extra photo scans on the camera (ROADMAP Stage 5 21i-ii and 21l; Kd's drawing of 2026-12-15,
// rulings/2026-12-15-21i-ii.md), the whole app with the server and Google Play stood in for.
//
// THE WORST THING: Ravi, a member of a paying business, pays and the phone says scans were added that the server does
// not hold (or never says so when it does), or the purchase is made for anybody but the person signed in. The first tests.
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import type { NutritionTargetsResponse } from "@app/shared";
import { App } from "../../src/App";
import type { BuyAnswer, PackPriceAnswer, PurchaseStore } from "../../src/purchases/port";
import { RAVI, fakeServer, kept, memoryStore, profile, tokens, type Reply } from "../kit";

// The camera package, stood in for in the tests: how many photos it took.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { camera } = require("expo-camera") as { camera: { permission: object; afterAsk: object; pictures: number } };

const extra = { copyName: "Feature 1", apiUrl: "http://localhost:3000" };
const noWait = () => Promise.resolve();
const ok = (body: unknown) => (): Reply => ({ status: 200, body });
const PLAN = { kcal: 2300, bmr: 1600, tdee: 2300, proteinG: 120, carbsG: 280, fatG: 75, noCalorieCut: false };
const TARGETS: NutritionTargetsResponse = { targets: PLAN, missing: [], targetWrongSide: false, source: "app", appTargets: PLAN, own: null, ownHeld: null };
const IRON = { own: null, businesses: [{ id: "4c1d2e3f-5a6b-4c7d-8e9f-0a1b2c3d4e5f", name: "Iron Temple Pune" }] };

/** The server: today's 3 scans used, and Ravi's extra scans as the test sets them. */
function serverFor(packs: { offered: boolean; left: number; usableToday: number; onSale?: { productId: string; scans: number } }, opts: { scans?: object; pro?: boolean; routes?: Record<string, () => Reply> } = {}) {
  const now = { onSale: { productId: "kwazo_scans_150", scans: 150 }, ...packs, mostADay: 15 };
  const fake = fakeServer({
    ...opts.routes,
    "/v1/auth/refresh": ok({ tokens: tokens(2) }),
    "/v1/nutrition/targets": ok(TARGETS),
    "/v1/nutrition/foods/recent": ok({ items: [] }),
    "/v1/nutrition/dishware": ok({ items: [], nextCursor: null }),
    "/v1/nutrition/meals": ok({ items: [], nextCursor: null }),
    "/v1/entitlements/me": ok({ entitlements: { pro_features: opts.pro ?? true, history_days: -1 } }),
    "/v1/nutrition/photo-scans": ok(opts.scans ?? { window: "day", limit: 3, left: 0 }),
    "/v1/nutrition/scan-packs": () => ({ status: 200, body: { ...now } }),
    "/v1/subscription/check": ok({ view: IRON, read: "read" }),
    "/v1/nutrition/analyze-photo": () => ({ status: 429, body: { error: "quota_exceeded", message: "No scans left." } }),
  });
  return { fake, packs: now };
}

/** Google Play, or the App Store on an iPhone (41l), stood in for: what it answers, and for whom it was asked. */
function storeFor(answers: { price?: PackPriceAnswer; buy?: BuyAnswer; test?: boolean; apple?: boolean } = {}, onBuy: () => void = () => undefined): PurchaseStore & { calls: string[] } {
  const calls: string[] = [];
  return {
    name: answers.test === true ? "the Test Store" : answers.apple === true ? "the App Store" : "Google Play",
    seller: answers.apple === true ? "app_store" : "google_play",
    test: answers.test === true,
    calls,
    prepare: (userId) => {
      calls.push(`prepare ${userId}`);
      return Promise.resolve(true);
    },
    prices: () => Promise.resolve({ kind: "none" }),
    buy: () => Promise.resolve({ kind: "failed" }),
    restore: () => Promise.resolve({ kind: "restored" }),
    packPrice: (userId, productId) => {
      calls.push(`packPrice ${userId} ${productId}`);
      return Promise.resolve(answers.price ?? { kind: "ok", priceText: "₹189.00" });
    },
    buyPack: (userId) => {
      calls.push(`buyPack ${userId}`);
      onBuy();
      return Promise.resolve(answers.buy ?? { kind: "bought" });
    },
  };
}

async function openCamera(fake: ReturnType<typeof fakeServer>, store: PurchaseStore | null) {
  await render(<App extra={extra} ask={fake.ask} store={memoryStore(kept(1))} wait={noWait} purchases={store} />);
  await fireEvent.press(await screen.findByRole("tab", { name: "Food" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Scan food" }));
}

/** The camera's button before the store has said its price, and after. */
const BUTTON = "Get 150 more photo scans";
const PRICED = "Get 150 more photo scans · ₹189";
const asked = (fake: ReturnType<typeof fakeServer>, path: string) => fake.asked.filter((a) => a.path === path);

beforeEach(() => {
  camera.permission = { granted: true, canAskAgain: true, status: "granted", expires: "never" };
  camera.afterAsk = camera.permission;
  camera.pictures = 0;
});

describe("WORST THING: only the server's count says the scans were added, and only for the person who paid", () => {
  it("Ravi pays: the server reads his purchase, its count grows, and only then is it said", async () => {
    const { fake, packs } = serverFor({ offered: true, left: 0, usableToday: 0 });
    // Google takes the payment; the server's count grows once it has asked RevenueCat.
    const store = storeFor({}, () => undefined);
    const check = fake.ask;
    let checked = 0;
    const ask: typeof check = (url, init) => {
      if (url.endsWith("/v1/subscription/check")) {
        checked += 1;
        packs.left = 150;
        packs.usableToday = 12;
      }
      return check(url, init);
    };
    await openCamera({ ...fake, ask }, store);
    expect(await screen.findByText("No photo scans left today. More tomorrow.")).toBeTruthy();
    await fireEvent.press(await screen.findByRole("button", { name: BUTTON }));
    expect(await screen.findByText("150 more photo scans")).toBeTruthy();
    expect(screen.getByText("₹189")).toBeTruthy();
    expect(screen.getByText("Used after your 3 daily scans")).toBeTruthy();
    expect(screen.getByText("They don’t expire")).toBeTruthy();
    expect(screen.getByText("Up to 15 scans a day in total")).toBeTruthy();
    expect(screen.getByText("Paid through Google Play.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Buy for ₹189" }));
    expect(await screen.findByText("Scans added")).toBeTruthy();
    expect(screen.getByText("You now have 150 extra photo scans.")).toBeTruthy();
    expect(checked).toBe(1);
    expect(store.calls).toEqual([`prepare ${RAVI.id}`, `packPrice ${RAVI.id} kwazo_scans_150`, `buyPack ${RAVI.id}`]);
    await fireEvent.press(screen.getByRole("button", { name: "Scan a meal" }));
    expect(await screen.findByText("150 extra photo scans left.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: BUTTON })).toBeNull();
  });

  it("WORST THING (41l): Priya pays Apple on her iPhone: 'The App Store has your payment' until the server's count grows, then added", async () => {
    const { fake, packs } = serverFor({ offered: true, left: 0, usableToday: 0 });
    const store = storeFor({ apple: true });
    await openCamera(fake, store);
    await fireEvent.press(await screen.findByRole("button", { name: BUTTON }));
    expect(await screen.findByText("Paid through the App Store.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Buy for ₹189" }));
    const box = within(await screen.findByTestId("scan-pack-waiting"));
    expect(box.getByText("The App Store has your payment. Your scans can take a minute to show here.")).toBeTruthy();
    expect(screen.queryByText("Scans added")).toBeNull();
    expect(screen.queryByText(/Google Play/)).toBeNull();
    packs.left = 150;
    packs.usableToday = 12;
    await fireEvent.press(box.getByRole("button", { name: "Check again" }));
    expect(await screen.findByText("Scans added")).toBeTruthy();
    expect(store.calls).toEqual([`prepare ${RAVI.id}`, `packPrice ${RAVI.id} kwazo_scans_150`, `buyPack ${RAVI.id}`]);
  });

  it("on an iPhone: an Apple Account the App Store sells nothing to, in Apple's words", async () => {
    const { fake } = serverFor({ offered: true, left: 0, usableToday: 0 });
    await openCamera(fake, storeFor({ apple: true, price: { kind: "none" } }));
    await fireEvent.press(await screen.findByRole("button", { name: BUTTON }));
    expect(await screen.findByText("Extra scans aren’t sold to this Apple Account.")).toBeTruthy();
  });

  it("on an iPhone: a purchase waiting for approval (Ask to Buy) says so in Apple's words", async () => {
    const { fake } = serverFor({ offered: true, left: 0, usableToday: 0 });
    await openCamera(fake, storeFor({ apple: true, buy: { kind: "pending" } }));
    await fireEvent.press(await screen.findByRole("button", { name: BUTTON }));
    await fireEvent.press(await screen.findByRole("button", { name: "Buy for ₹189" }));
    expect(within(await screen.findByTestId("scan-pack-waiting")).getByText("Your scans are added once your purchase is approved.")).toBeTruthy();
  });

  it("paid, and the server's count has not grown: never said added; the camera keeps saying so, with Check again, until it has", async () => {
    const { fake, packs } = serverFor({ offered: true, left: 0, usableToday: 0 });
    await openCamera(fake, storeFor());
    await fireEvent.press(await screen.findByRole("button", { name: BUTTON }));
    await fireEvent.press(await screen.findByRole("button", { name: "Buy for ₹189" }));
    expect(await screen.findByText("Payment received")).toBeTruthy();
    const box = within(screen.getByTestId("scan-pack-waiting"));
    expect(box.getByText("Google Play has your payment. Your scans can take a minute to show here.")).toBeTruthy();
    expect(screen.queryByText("Scans added")).toBeNull();
    await fireEvent.press(box.getByRole("button", { name: "Check again" }));
    expect(await screen.findByText("Not there yet. Check again in a minute.")).toBeTruthy();
    // Ravi closes the box: the camera still says it, never "No photo scans left", and offers no second purchase.
    await fireEvent.press(box.getByRole("button", { name: "Close" }));
    await waitFor(() => {
      expect(screen.queryByTestId("scan-pack-waiting")).toBeNull();
    });
    expect(screen.getByText("Google Play has your payment. Your scans can take a minute to show here.")).toBeTruthy();
    expect(screen.queryByText("No photo scans left today. More tomorrow.")).toBeNull();
    expect(screen.queryByRole("button", { name: BUTTON })).toBeNull();
    packs.left = 150;
    packs.usableToday = 12;
    await fireEvent.press(screen.getByRole("button", { name: "Check again" }));
    expect(await screen.findByText("150 extra photo scans left.")).toBeTruthy();
  });

  it("a payment Google is waiting for (UPI, a bank): said in the box and on the camera after it is closed", async () => {
    const { fake } = serverFor({ offered: true, left: 0, usableToday: 0 });
    await openCamera(fake, storeFor({ buy: { kind: "pending" } }));
    await fireEvent.press(await screen.findByRole("button", { name: BUTTON }));
    await fireEvent.press(await screen.findByRole("button", { name: "Buy for ₹189" }));
    expect(await screen.findByText("Payment pending")).toBeTruthy();
    await fireEvent.press(within(screen.getByTestId("scan-pack-waiting")).getByRole("button", { name: "Close" }));
    await waitFor(() => {
      expect(screen.queryByTestId("scan-pack-waiting")).toBeNull();
    });
    expect(screen.getByText("Your scans are added once Google Play has your payment.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Check again" })).toBeTruthy();
  });

  it("RevenueCat's Test Store on a laptop's copy: said that nothing is added for it", async () => {
    const { fake } = serverFor({ offered: true, left: 0, usableToday: 0 });
    await openCamera(fake, storeFor({ test: true }));
    await fireEvent.press(await screen.findByRole("button", { name: BUTTON }));
    // The box names the store this copy sells through, never Google Play for the Test Store (21e-ii's round one, L6).
    expect(await screen.findByText("Paid through the Test Store.")).toBeTruthy();
    expect(screen.queryByText("Paid through Google Play.")).toBeNull();
    await fireEvent.press(await screen.findByRole("button", { name: "Buy for ₹189" }));
    expect(await screen.findByText("This was RevenueCat's Test Store, which sells for nothing. No scans are added for it.")).toBeTruthy();
    expect(screen.queryByText("Scans added")).toBeNull();
  });
});

describe("the box, as Ravi meets it", () => {
  it("the shutter with no scans left opens the box, and no photo is taken or sent", async () => {
    const { fake } = serverFor({ offered: true, left: 0, usableToday: 0 });
    await openCamera(fake, storeFor());
    await screen.findByRole("button", { name: BUTTON });
    await fireEvent.press(screen.getByRole("button", { name: "Take photo" }));
    expect(await screen.findByText("150 more photo scans")).toBeTruthy();
    expect(camera.pictures).toBe(0);
    expect(asked(fake, "/v1/nutrition/analyze-photo")).toEqual([]);
  });

  it("Not now closes it and buys nothing; closed by Ravi in Google's box, nothing is said", async () => {
    const { fake } = serverFor({ offered: true, left: 0, usableToday: 0 });
    const store = storeFor({ buy: { kind: "cancelled" } });
    await openCamera(fake, store);
    await fireEvent.press(await screen.findByRole("button", { name: BUTTON }));
    await fireEvent.press(await screen.findByRole("button", { name: "Buy for ₹189" }));
    await waitFor(() => {
      expect(store.calls).toContain(`buyPack ${RAVI.id}`);
    });
    expect(screen.getByText("150 more photo scans")).toBeTruthy();
    expect(asked(fake, "/v1/subscription/check")).toEqual([]);
    await fireEvent.press(screen.getByRole("button", { name: "Not now" }));
    await waitFor(() => {
      expect(screen.queryByText("150 more photo scans")).toBeNull();
    });
    expect(screen.getByRole("button", { name: PRICED })).toBeTruthy();
  });

  it("Google still finishing the last purchase: a second one is not made, and it is said", async () => {
    const { fake } = serverFor({ offered: true, left: 0, usableToday: 0 });
    await openCamera(fake, storeFor({ buy: { kind: "already" } }));
    await fireEvent.press(await screen.findByRole("button", { name: BUTTON }));
    await fireEvent.press(await screen.findByRole("button", { name: "Buy for ₹189" }));
    expect(await screen.findByText("Google Play is still finishing your last purchase. Check again in a minute.")).toBeTruthy();
  });

  it("round one's L2: a Google account the store sells nothing to is told once, and then never offered them again", async () => {
    const { fake } = serverFor({ offered: true, left: 0, usableToday: 0 });
    await openCamera(fake, storeFor({ price: { kind: "none" } }));
    await fireEvent.press(await screen.findByRole("button", { name: BUTTON }));
    expect(await screen.findByText("Extra scans aren’t sold to this Google Play account.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Buy for/ })).toBeNull();
    await fireEvent.press(within(screen.getByTestId("scan-pack-offer")).getByRole("button", { name: "Close" }));
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: BUTTON })).toBeNull();
    });
    // The shutter is the camera's again: no box that only says the same.
    await fireEvent.press(screen.getByRole("button", { name: "Take photo" }));
    await waitFor(() => {
      expect(camera.pictures).toBe(1);
    });
  });

  it("round one's L3: once the store has said its price, the camera's button says the same one", async () => {
    const { fake } = serverFor({ offered: true, left: 0, usableToday: 0 });
    await openCamera(fake, storeFor({ price: { kind: "ok", priceText: "$1.99" } }));
    // Before the store has answered: no price at all, never one in another country's money (21l).
    expect(await screen.findByRole("button", { name: BUTTON })).toBeTruthy();
    expect(screen.queryByText(/₹|\$/)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: BUTTON }));
    expect(await screen.findByRole("button", { name: "Buy for $1.99" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Not now" }));
    expect(await screen.findByRole("button", { name: "Get 150 more photo scans · $1.99" })).toBeTruthy();
  });

  it("WORST THING (21l): what is on sale is the server's word: the number said, and the product the store is asked for", async () => {
    const { fake } = serverFor({ offered: true, left: 0, usableToday: 0, onSale: { productId: "kwazo_scans_200", scans: 200 } });
    const store = storeFor();
    await openCamera(fake, store);
    await fireEvent.press(await screen.findByRole("button", { name: "Get 200 more photo scans" }));
    expect(await screen.findByText("200 more photo scans")).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Buy for ₹189" })).toBeTruthy();
    expect(store.calls).toEqual([`prepare ${RAVI.id}`, `packPrice ${RAVI.id} kwazo_scans_200`]);
    expect(screen.queryByText(/150|100/)).toBeNull();
  });

  it("a member of a business outside India, 7 a day used: offered the scans, in dollars (Kd, 2026-12-25)", async () => {
    const { fake } = serverFor({ offered: true, left: 0, usableToday: 0 }, { scans: { window: "day", limit: 7, left: 0 } });
    await openCamera(fake, storeFor({ price: { kind: "ok", priceText: "$1.99" } }));
    await fireEvent.press(await screen.findByRole("button", { name: BUTTON }));
    expect(await screen.findByText("Used after your 7 daily scans")).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Buy for $1.99" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "See KWAZO Pro" })).toBeNull();
  });

  it("round one's H1: a payment Google never finishes never shuts Ravi out: the shutter opens the box on it, with Check again", async () => {
    const { fake } = serverFor({ offered: true, left: 0, usableToday: 0 });
    const store = storeFor({ buy: { kind: "pending" } });
    await openCamera(fake, store);
    await fireEvent.press(await screen.findByRole("button", { name: BUTTON }));
    await fireEvent.press(await screen.findByRole("button", { name: "Buy for ₹189" }));
    await fireEvent.press(within(await screen.findByTestId("scan-pack-waiting")).getByRole("button", { name: "Close" }));
    await waitFor(() => {
      expect(screen.queryByTestId("scan-pack-waiting")).toBeNull();
    });
    // The count never grows. The shutter takes no photo the server would refuse: it opens the box on the payment.
    await fireEvent.press(screen.getByRole("button", { name: "Take photo" }));
    const box = within(await screen.findByTestId("scan-pack-waiting"));
    expect(box.getByText("Your scans are added once Google Play has your payment.")).toBeTruthy();
    expect(box.getByRole("button", { name: "Check again" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Buy for/ })).toBeNull();
    expect(camera.pictures).toBe(0);
    expect(store.calls.filter((c) => c.startsWith("buyPack"))).toHaveLength(1);
  });
});

describe("WORST THING: nobody else is told of Ravi's payment", () => {
  // Signing out draws the app afresh for Asha, so this is the whole way a person goes; the person check that holds even
  // where the camera stayed (packWaitingFor) is scanPack.test.ts' table.
  it("Ravi pays, signs out, and Asha signs in on his phone: her camera says nothing of it", async () => {
    const ASHA = { ...RAVI, id: "2c9e7d41-5a3b-4f6e-8d2c-1b0a9f8e7d6c", email: "asha@example.com", displayName: "Asha" };
    const { fake } = serverFor(
      { offered: true, left: 0, usableToday: 0 },
      {
        routes: {
          "/v1/auth/logout": ok({}),
          "/v1/auth/code/send": ok({ message: "Sent.", resendAfterSeconds: 60, expiresInSeconds: 600 }),
          "/v1/auth/code/verify": ok({ user: ASHA, isNewAccount: false, tokens: tokens(7) }),
        },
      },
    );
    // Who the server answers /v1/users/me for: Ravi until Asha's sign-in.
    const ask: typeof fake.ask = (url, init) =>
      new URL(url).pathname === "/v1/users/me" && init.headers?.authorization === "Bearer access-7"
        ? Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(profile(true, ASHA)) })
        : fake.ask(url, init);
    await openCamera({ ...fake, ask }, storeFor());
    await fireEvent.press(await screen.findByRole("button", { name: BUTTON }));
    await fireEvent.press(await screen.findByRole("button", { name: "Buy for ₹189" }));
    await fireEvent.press(within(await screen.findByTestId("scan-pack-waiting")).getByRole("button", { name: "Close" }));
    await waitFor(() => {
      expect(screen.queryByTestId("scan-pack-waiting")).toBeNull();
    });
    expect(screen.getByText("Google Play has your payment. Your scans can take a minute to show here.")).toBeTruthy();
    await fireEvent.press(screen.getAllByRole("button", { name: "Close" })[0] ?? screen.getByRole("button", { name: "Close" }));

    await fireEvent.press(await screen.findByRole("tab", { name: "Me" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Sign out" }));
    const inTheBox = screen.getAllByRole("button", { name: "Sign out" })[1];
    if (inTheBox === undefined) throw new Error("the box's Sign out was expected");
    await fireEvent.press(inTheBox);
    await fireEvent.changeText(await screen.findByLabelText("Email"), "asha@example.com");
    await fireEvent.press(screen.getByRole("button", { name: "Continue" }));
    await fireEvent.changeText(await screen.findByLabelText("6-digit code"), "123456");
    await fireEvent.press(screen.getByRole("button", { name: "Continue" }));

    await fireEvent.press(await screen.findByRole("tab", { name: "Food" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Scan food" }));
    expect(await screen.findByRole("button", { name: BUTTON })).toBeTruthy();
    expect(screen.queryByText("Google Play has your payment. Your scans can take a minute to show here.")).toBeNull();
    expect(screen.queryByRole("button", { name: "Check again" })).toBeNull();
  });
});

describe("a member of a business on its free trial (4a-i)", () => {
  const TRIAL = (left: number) => ({ window: "trial", limit: 5, left, gymName: "Iron Temple", afterADay: 7 });
  it("sees whose trial the scans are, under the camera's line, and what comes once its plan starts", async () => {
    const { fake } = serverFor({ offered: false, left: 0, usableToday: 0 }, { scans: TRIAL(3) });
    await openCamera(fake, storeFor());
    expect(await screen.findByText("3 of 5 photo scans left.")).toBeTruthy();
    expect(screen.getByText("You have KWAZO through Iron Temple: 5 photo scans during its free trial, then 7 a day once its plan starts.")).toBeTruthy();
  });

  it("WORST THING: all 5 used: no 'more tomorrow', no KWAZO Pro, and the business is never said to owe anything", async () => {
    const { fake } = serverFor({ offered: false, left: 0, usableToday: 0 }, { scans: TRIAL(0) });
    await openCamera(fake, storeFor());
    expect(await screen.findByText("No photo scans left.")).toBeTruthy();
    expect(screen.getByText("You’ve used the 5 photo scans in Iron Temple’s free trial. Members get 7 a day once its plan starts.")).toBeTruthy();
    expect(screen.queryByText(/tomorrow|subscribe|pay/i)).toBeNull();
    expect(screen.queryByRole("button", { name: "See KWAZO Pro" })).toBeNull();
  });
});

describe("who is never offered the scans", () => {
  it("somebody the server offers nothing (their scans set by KWAZO): no button, and the shutter scans as before", async () => {
    const { fake } = serverFor({ offered: false, left: 0, usableToday: 0 }, { scans: { window: "day", limit: 7, left: 0 } });
    await openCamera(fake, storeFor());
    expect(await screen.findByText("No photo scans left today. More tomorrow.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: BUTTON })).toBeNull();
    expect(screen.queryByRole("button", { name: "See KWAZO Pro" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Take photo" }));
    await waitFor(() => {
      expect(camera.pictures).toBe(1);
    });
  });

  it("an iPhone, which sells nothing yet: no button", async () => {
    const { fake } = serverFor({ offered: true, left: 0, usableToday: 0 });
    await openCamera(fake, null);
    expect(await screen.findByText("No photo scans left today. More tomorrow.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: BUTTON })).toBeNull();
  });

  it("the free plan with the month's 3 used: See KWAZO Pro, never the scans", async () => {
    const { fake } = serverFor({ offered: false, left: 0, usableToday: 0 }, { scans: { window: "month", limit: 3, left: 0 }, pro: false });
    await openCamera(fake, storeFor());
    expect(await screen.findByText(/^No photo scans left this month\. More (on 1 [A-Z][a-z]+|tomorrow|later today)\.$/)).toBeTruthy();
    expect(await screen.findByRole("button", { name: "See KWAZO Pro" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: BUTTON })).toBeNull();
  });
});
