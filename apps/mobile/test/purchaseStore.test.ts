// The one file that talks to RevenueCat's package (ROADMAP Stage 5 21e-ii), with RevenueCat's package stood in for by
// one that remembers whom it holds, as the real one does (`configure` with an id, `logIn` to another, `getAppUserID`).
//
// THE WORST THING ON THE PHONE: a second person signing in on the same phone buys, or restores, under the first
// person's id, and so gets, or takes, their KWAZO Pro. The first three tests are those.
import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: string[] = [];
let holding: string | null = null;
let logInFails = false;
let answerAs: string | null = null;
let offerings: { current: { monthly: unknown; annual: unknown } | null } = { current: null };
let purchaseError: Error | null = null;
/** What `getProducts` answers for the extra scans (21i-ii), and what it was asked for. */
let products: { identifier: string; priceString: string }[] = [];
let productsError: Error | null = null;
/** An error as RevenueCat's package rejects with one: its code on it. */
const coded = (code: string) => Object.assign(new Error(`code ${code}`), { code });

const pkg = (id: string, price: number, priceString: string, pricePerMonthString: string | null) => ({ identifier: id, product: { price, priceString, pricePerMonthString } });
const MONTHLY = pkg("$rc_monthly", 7.99, "$7.99", "$7.99");
const YEARLY = pkg("$rc_annual", 69.99, "$69.99", "$5.83");

vi.mock("react-native-purchases", () => ({
  default: {
    configure: (config: { apiKey: string; appUserID?: string | null; diagnosticsEnabled?: boolean; automaticDeviceIdentifierCollectionEnabled?: boolean }) => {
      calls.push(`configure ${config.appUserID ?? "nobody"} diagnostics:${String(config.diagnosticsEnabled)} deviceIds:${String(config.automaticDeviceIdentifierCollectionEnabled)}`);
      holding = config.appUserID ?? "$RCAnonymousID:x";
    },
    logIn: (id: string) => {
      calls.push(`logIn ${id}`);
      if (logInFails) return Promise.reject(coded("10"));
      holding = id;
      return Promise.resolve({ customerInfo: {}, created: false });
    },
    logOut: () => {
      calls.push("logOut");
      holding = "$RCAnonymousID:y";
      return Promise.resolve({});
    },
    getAppUserID: () => Promise.resolve(answerAs ?? holding ?? ""),
    getOfferings: () => {
      calls.push(`getOfferings as ${String(holding)}`);
      return Promise.resolve(offerings);
    },
    purchasePackage: (p: { identifier: string }) => {
      calls.push(`purchasePackage ${p.identifier} as ${String(holding)}`);
      return purchaseError === null ? Promise.resolve({ productIdentifier: p.identifier }) : Promise.reject(purchaseError);
    },
    getProducts: (ids: string[], category: string) => {
      calls.push(`getProducts ${ids.join(",")} ${category} as ${String(holding)}`);
      return productsError === null ? Promise.resolve(products) : Promise.reject(productsError);
    },
    purchaseStoreProduct: (p: { identifier: string }) => {
      calls.push(`purchaseStoreProduct ${p.identifier} as ${String(holding)}`);
      return purchaseError === null ? Promise.resolve({ productIdentifier: p.identifier }) : Promise.reject(purchaseError);
    },
    restorePurchases: () => {
      calls.push(`restorePurchases as ${String(holding)}`);
      return Promise.resolve({});
    },
  },
  PRODUCT_CATEGORY: { NON_SUBSCRIPTION: "NON_SUBSCRIPTION", SUBSCRIPTION: "SUBSCRIPTION" },
  PURCHASES_ERROR_CODE: {
    PURCHASE_CANCELLED_ERROR: "1",
    STORE_PROBLEM_ERROR: "2",
    PURCHASE_NOT_ALLOWED_ERROR: "3",
    PRODUCT_ALREADY_PURCHASED_ERROR: "6",
    RECEIPT_ALREADY_IN_USE_ERROR: "7",
    NETWORK_ERROR: "10",
    PAYMENT_PENDING_ERROR: "20",
    OFFLINE_CONNECTION_ERROR: "35",
  },
}));

const noted: string[] = [];
vi.mock("../src/purchases/usedHere", () => ({ noteUsedHere: (id: string) => noted.push(id), usedHere: () => false }));

const { createPurchaseStore } = await import("../src/purchases/store");

/** The extra scans as Google Play sells them in India. */
const PACK = { identifier: "kwazo_scans_100", priceString: "₹49.00" };

/** Which store each key sells through, as `sellsHere` says on each phone. */
const TEST_STORE = { seller: "google_play", test: true } as const;
const GOOGLE_PLAY = { seller: "google_play", test: false } as const;
const APP_STORE = { seller: "app_store", test: false } as const;

const MAYA = "5f0c7c0e-6a3b-4f7e-9a51-2d3b4c5d6e7f";
const LEO = "0d1e2f3a-4b5c-4d6e-8f70-81a2b3c4d5e6";

beforeEach(() => {
  calls.length = 0;
  noted.length = 0;
  holding = null;
  logInFails = false;
  answerAs = null;
  offerings = { current: { monthly: MONTHLY, annual: YEARLY } };
  purchaseError = null;
  products = [PACK];
  productsError = null;
});

describe("WORST THING: a purchase is only ever made for the person signed in now", () => {
  it("Leo signs in on Maya's phone: RevenueCat is switched to Leo by his id before his prices or his purchase, and never signed out", async () => {
    const store = createPurchaseStore("test_KeyForTheSuite01", TEST_STORE);
    expect(await store.prepare(MAYA)).toBe(true);
    await store.prices(MAYA);
    expect(await store.buy(MAYA, "year")).toEqual({ kind: "bought" });
    // Maya signs out; Leo signs in on the same phone and opens KWAZO Pro.
    expect(await store.prepare(LEO)).toBe(true);
    await store.prices(LEO);
    expect(await store.buy(LEO, "month")).toEqual({ kind: "bought" });
    expect(await store.restore(LEO)).toEqual({ kind: "restored" });
    expect(calls).toEqual([
      "configure 5f0c7c0e-6a3b-4f7e-9a51-2d3b4c5d6e7f diagnostics:false deviceIds:false",
      `getOfferings as ${MAYA}`,
      `purchasePackage $rc_annual as ${MAYA}`,
      `logIn ${LEO}`,
      `getOfferings as ${LEO}`,
      `purchasePackage $rc_monthly as ${LEO}`,
      `restorePurchases as ${LEO}`,
    ]);
    expect(noted).toEqual([MAYA, LEO]);
  });

  it("a switch that fails buys nothing and restores nothing: Maya's id is never used for Leo", async () => {
    const store = createPurchaseStore("test_KeyForTheSuite01", TEST_STORE);
    await store.prepare(MAYA);
    await store.prices(MAYA);
    logInFails = true;
    expect(await store.prepare(LEO)).toBe(false);
    expect(await store.buy(LEO, "year")).toEqual({ kind: "offline" });
    expect(await store.restore(LEO)).toEqual({ kind: "offline" });
    expect(calls.filter((c) => c.startsWith("purchasePackage") || c.startsWith("restorePurchases"))).toEqual([]);
    expect(noted).toEqual([MAYA]);
  });

  it("RevenueCat holding anybody but the person asked about, at the moment of buying, buys nothing", async () => {
    const store = createPurchaseStore("test_KeyForTheSuite01", TEST_STORE);
    await store.prepare(LEO);
    await store.prices(LEO);
    answerAs = MAYA;
    expect(await store.buy(LEO, "year")).toEqual({ kind: "offline" });
    expect(calls.filter((c) => c.startsWith("purchasePackage"))).toEqual([]);
  });

  it("RevenueCat is never started with no id, and started once however many ask at the same moment", async () => {
    const store = createPurchaseStore("test_KeyForTheSuite01", TEST_STORE);
    await Promise.all([store.prepare(MAYA), store.prepare(MAYA), store.prices(MAYA)]);
    expect(calls.filter((c) => c.startsWith("configure"))).toEqual(["configure 5f0c7c0e-6a3b-4f7e-9a51-2d3b4c5d6e7f diagnostics:false deviceIds:false"]);
    expect(calls).not.toContain("logOut");
  });
});

describe("WORST THING (41l): on an iPhone too, a purchase is only ever made for the person signed in now", () => {
  it("Leo signs in on Maya's iPhone: the App Store's plans and scans are priced, bought and restored only as Leo", async () => {
    const store = createPurchaseStore("appl_KeyForTheSuite01", APP_STORE);
    expect(await store.prepare(MAYA)).toBe(true);
    await store.prices(MAYA);
    expect(await store.buy(MAYA, "month")).toEqual({ kind: "bought" });
    expect(await store.packPrice(MAYA)).toEqual({ kind: "ok", priceText: "₹49.00" });
    // Maya signs out; Leo signs in on the same iPhone. Nothing read for Maya is bought for him.
    expect(await store.prepare(LEO)).toBe(true);
    expect(await store.buy(LEO, "year")).toEqual({ kind: "failed" });
    expect(await store.buyPack(LEO)).toEqual({ kind: "failed" });
    await store.prices(LEO);
    expect(await store.buy(LEO, "year")).toEqual({ kind: "bought" });
    expect(await store.restore(LEO)).toEqual({ kind: "restored" });
    expect(calls).toEqual([
      "configure 5f0c7c0e-6a3b-4f7e-9a51-2d3b4c5d6e7f diagnostics:false deviceIds:false",
      `getOfferings as ${MAYA}`,
      `purchasePackage $rc_monthly as ${MAYA}`,
      `getProducts kwazo_scans_100 NON_SUBSCRIPTION as ${MAYA}`,
      `logIn ${LEO}`,
      `getOfferings as ${LEO}`,
      `purchasePackage $rc_annual as ${LEO}`,
      `restorePurchases as ${LEO}`,
    ]);
    expect(calls).not.toContain("logOut");
  });

  it("RevenueCat holding anybody but Leo at the moment of buying buys nothing on an iPhone", async () => {
    const store = createPurchaseStore("appl_KeyForTheSuite01", APP_STORE);
    await store.prices(LEO);
    await store.packPrice(LEO);
    answerAs = MAYA;
    expect(await store.buy(LEO, "year")).toEqual({ kind: "offline" });
    expect(await store.buyPack(LEO)).toEqual({ kind: "offline" });
    expect(calls.filter((c) => c.startsWith("purchase"))).toEqual([]);
  });

  it.each([
    ["closed in Apple's box", coded("1"), "cancelled"],
    ["Ask to Buy: waiting for the family's organiser to approve", coded("20"), "pending"],
    ["purchases switched off in Screen Time", coded("3"), "not_allowed"],
    ["the App Store's own problem", coded("2"), "failed"],
    ["no network", coded("10"), "offline"],
  ])("the App Store: %s", async (_name, err, kind) => {
    const store = createPurchaseStore("appl_KeyForTheSuite01", APP_STORE);
    await store.prices(MAYA);
    purchaseError = err;
    expect((await store.buy(MAYA, "month")).kind).toBe(kind);
  });
});

describe("what the store answers", () => {
  it("round one's L6: RevenueCat's Test Store says it is one; Google Play's key is Google Play", () => {
    expect(createPurchaseStore("test_KeyForTheSuite01", TEST_STORE)).toMatchObject({ name: "the Test Store", test: true });
    expect(createPurchaseStore("goog_KeyForTheSuite01", GOOGLE_PLAY)).toMatchObject({ name: "Google Play", seller: "google_play", test: false });
    expect(createPurchaseStore("appl_KeyForTheSuite01", APP_STORE)).toMatchObject({ name: "the App Store", seller: "app_store", test: false });
    expect(createPurchaseStore("test_KeyForTheSuite01", { seller: "app_store", test: true })).toMatchObject({ name: "the Test Store", seller: "app_store", test: true });
  });

  it("the store's own prices, in its own words; nothing when it has neither plan", async () => {
    const store = createPurchaseStore("test_KeyForTheSuite01", TEST_STORE);
    expect(await store.prices(MAYA)).toEqual({
      kind: "ok",
      monthly: { interval: "month", price: 7.99, priceText: "$7.99", perMonthText: null },
      yearly: { interval: "year", price: 69.99, priceText: "$69.99", perMonthText: "$5.83" },
    });
    offerings = { current: { monthly: MONTHLY, annual: null } };
    expect(await store.prices(MAYA)).toEqual({ kind: "none" });
    offerings = { current: null };
    expect(await store.prices(MAYA)).toEqual({ kind: "none" });
  });

  it("a buy before the prices were read buys nothing", async () => {
    const store = createPurchaseStore("test_KeyForTheSuite01", TEST_STORE);
    expect(await store.buy(MAYA, "year")).toEqual({ kind: "failed" });
    expect(calls.filter((c) => c.startsWith("purchasePackage"))).toEqual([]);
  });

  it.each([
    ["closed by the person", coded("1"), "cancelled"],
    ["Google waits for a cash or bank payment", coded("20"), "pending"],
    ["this Google account already has it", coded("6"), "already"],
    ["another KWAZO account holds this purchase", coded("7"), "already"],
    ["purchases not allowed on the phone", coded("3"), "not_allowed"],
    ["no network", coded("10"), "offline"],
    ["offline", coded("35"), "offline"],
    ["Google Play's own problem", coded("2"), "failed"],
    ["anything else", new Error("?"), "failed"],
  ])("%s", async (_name, err, kind) => {
    const store = createPurchaseStore("test_KeyForTheSuite01", TEST_STORE);
    await store.prices(MAYA);
    purchaseError = err;
    expect((await store.buy(MAYA, "month")).kind).toBe(kind);
  });
});

describe("100 extra photo scans (21i-ii)", () => {
  it("WORST THING: Leo signs in on Priya's phone: the scans are priced and bought only as Leo, and Maya's price is forgotten", async () => {
    const store = createPurchaseStore("goog_KeyForTheSuite01", GOOGLE_PLAY);
    expect(await store.prepare(MAYA)).toBe(true);
    expect(await store.packPrice(MAYA)).toEqual({ kind: "ok", priceText: "₹49.00" });
    // Maya signs out; Leo signs in and presses Buy without his own price read: nothing is bought.
    expect(await store.buyPack(LEO)).toEqual({ kind: "failed" });
    expect(await store.packPrice(LEO)).toEqual({ kind: "ok", priceText: "₹49.00" });
    expect(await store.buyPack(LEO)).toEqual({ kind: "bought" });
    expect(calls).toEqual([
      "configure 5f0c7c0e-6a3b-4f7e-9a51-2d3b4c5d6e7f diagnostics:false deviceIds:false",
      `getProducts kwazo_scans_100 NON_SUBSCRIPTION as ${MAYA}`,
      `logIn ${LEO}`,
      `getProducts kwazo_scans_100 NON_SUBSCRIPTION as ${LEO}`,
      `purchaseStoreProduct kwazo_scans_100 as ${LEO}`,
    ]);
  });

  it("WORST THING: RevenueCat holding anybody else at the moment of buying buys nothing", async () => {
    const store = createPurchaseStore("goog_KeyForTheSuite01", GOOGLE_PLAY);
    await store.packPrice(LEO);
    answerAs = MAYA;
    expect(await store.buyPack(LEO)).toEqual({ kind: "offline" });
    expect(calls.filter((c) => c.startsWith("purchaseStoreProduct"))).toEqual([]);
  });

  it("a buy before the price was read buys nothing", async () => {
    const store = createPurchaseStore("goog_KeyForTheSuite01", GOOGLE_PLAY);
    expect(await store.buyPack(MAYA)).toEqual({ kind: "failed" });
    expect(calls.filter((c) => c.startsWith("purchaseStoreProduct"))).toEqual([]);
  });

  it("only our product is sold: the store selling none, or another one, sells nothing", async () => {
    const store = createPurchaseStore("goog_KeyForTheSuite01", GOOGLE_PLAY);
    products = [];
    expect(await store.packPrice(MAYA)).toEqual({ kind: "none" });
    expect(await store.buyPack(MAYA)).toEqual({ kind: "failed" });
    products = [{ identifier: "kwazo_scans_1000", priceString: "₹1.00" }];
    expect(await store.packPrice(MAYA)).toEqual({ kind: "none" });
    expect(await store.buyPack(MAYA)).toEqual({ kind: "failed" });
    // Google Play's one-time product with a purchase option after its id is ours.
    products = [{ identifier: "kwazo_scans_100:india", priceString: "₹49.00" }];
    expect(await store.packPrice(MAYA)).toEqual({ kind: "ok", priceText: "₹49.00" });
    expect(await store.buyPack(MAYA)).toEqual({ kind: "bought" });
    expect(calls.filter((c) => c.startsWith("purchaseStoreProduct"))).toEqual([`purchaseStoreProduct kwazo_scans_100:india as ${MAYA}`]);
  });

  it("no network while reading the price is offline; anything else is a failure", async () => {
    const store = createPurchaseStore("goog_KeyForTheSuite01", GOOGLE_PLAY);
    productsError = coded("10");
    expect(await store.packPrice(MAYA)).toEqual({ kind: "offline" });
    productsError = new Error("?");
    expect(await store.packPrice(MAYA)).toEqual({ kind: "failed" });
  });

  it.each([
    ["closed by the person", coded("1"), "cancelled"],
    ["Google waits for a UPI, cash or bank payment", coded("20"), "pending"],
    ["Google still holds the last pack, not yet finished", coded("6"), "already"],
    ["no network", coded("10"), "offline"],
    ["anything else", new Error("?"), "failed"],
  ])("%s", async (_name, err, kind) => {
    const store = createPurchaseStore("goog_KeyForTheSuite01", GOOGLE_PLAY);
    await store.packPrice(MAYA);
    purchaseError = err;
    expect((await store.buyPack(MAYA)).kind).toBe(kind);
  });
});
