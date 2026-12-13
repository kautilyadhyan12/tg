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
    restorePurchases: () => {
      calls.push(`restorePurchases as ${String(holding)}`);
      return Promise.resolve({});
    },
  },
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
});

describe("WORST THING: a purchase is only ever made for the person signed in now", () => {
  it("Leo signs in on Maya's phone: RevenueCat is switched to Leo by his id before his prices or his purchase, and never signed out", async () => {
    const store = createPurchaseStore("test_KeyForTheSuite01");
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
    const store = createPurchaseStore("test_KeyForTheSuite01");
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
    const store = createPurchaseStore("test_KeyForTheSuite01");
    await store.prepare(LEO);
    await store.prices(LEO);
    answerAs = MAYA;
    expect(await store.buy(LEO, "year")).toEqual({ kind: "offline" });
    expect(calls.filter((c) => c.startsWith("purchasePackage"))).toEqual([]);
  });

  it("RevenueCat is never started with no id, and started once however many ask at the same moment", async () => {
    const store = createPurchaseStore("test_KeyForTheSuite01");
    await Promise.all([store.prepare(MAYA), store.prepare(MAYA), store.prices(MAYA)]);
    expect(calls.filter((c) => c.startsWith("configure"))).toEqual(["configure 5f0c7c0e-6a3b-4f7e-9a51-2d3b4c5d6e7f diagnostics:false deviceIds:false"]);
    expect(calls).not.toContain("logOut");
  });
});

describe("what the store answers", () => {
  it("round one's L6: RevenueCat's Test Store says it is one; Google Play's key is Google Play", () => {
    expect(createPurchaseStore("test_KeyForTheSuite01")).toMatchObject({ name: "the Test Store", test: true });
    expect(createPurchaseStore("goog_KeyForTheSuite01")).toMatchObject({ name: "Google Play", test: false });
  });

  it("the store's own prices, in its own words; nothing when it has neither plan", async () => {
    const store = createPurchaseStore("test_KeyForTheSuite01");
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
    const store = createPurchaseStore("test_KeyForTheSuite01");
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
    const store = createPurchaseStore("test_KeyForTheSuite01");
    await store.prices(MAYA);
    purchaseError = err;
    expect((await store.buy(MAYA, "month")).kind).toBe(kind);
  });
});
