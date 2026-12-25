// The one file that talks to RevenueCat's package (ROADMAP Stage 5 21e-ii, and 21i-ii's extra photo scans; react-native-purchases 11.1.0, its own
// types read in the installed package, 2026-12-13). An adapter: the package's shapes stop here. The same calls sell through
// Google Play on Android and the App Store on an iPhone (41l): RevenueCat's package opens each store's own box.
//
// The rules it keeps (rulings/2026-12-13-21e-ii.md):
// - RevenueCat is started only for a person, by their own store id (21e-v, `storeId.ts`), never by the KWAZO id others
//   see, and never with no id, so no purchase is ever made under a nameless one, which RevenueCat would merge into, or
//   move away from, the person who paid.
// - It is never signed out. RevenueCat's sign-out makes a nameless id, and with the project's "transfer" setting a
//   nameless id that restores takes the purchase from the person who paid. The next person to sign in is switched to
//   by their own id (`logIn`) before anything of theirs is read or bought.
// - Right before the store's box opens, RevenueCat must hold this person's id; otherwise nothing is bought.
// - Nothing is sent to RevenueCat that it does not need: no diagnostics, no device ids for advertising partners.
import Purchases, { PRODUCT_CATEGORY, PURCHASES_ERROR_CODE, type PurchasesPackage, type PurchasesStoreProduct } from "react-native-purchases";
import type { BuyAnswer, Interval, PackPriceAnswer, PricesAnswer, PurchaseStore, RestoreAnswer, StorePrice } from "./port";
import type { SellsHere } from "./seller";
import { noteUsedHere, storeIdNoted } from "./usedHere";
import { sellerName } from "./words";

/** The error's code, as RevenueCat's package rejects with it; null for anything else. */
function codeOf(err: unknown): string | null {
  if (typeof err !== "object" || err === null || !("code" in err)) return null;
  const code: unknown = err.code;
  return typeof code === "string" ? code : null;
}

const OFFLINE = new Set<string>([PURCHASES_ERROR_CODE.NETWORK_ERROR, PURCHASES_ERROR_CODE.OFFLINE_CONNECTION_ERROR]);

function buyAnswerOf(err: unknown): BuyAnswer {
  const code = codeOf(err);
  if (code === PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR) return { kind: "cancelled" };
  if (code === PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR) return { kind: "pending" };
  if (code === PURCHASES_ERROR_CODE.PRODUCT_ALREADY_PURCHASED_ERROR || code === PURCHASES_ERROR_CODE.RECEIPT_ALREADY_IN_USE_ERROR) return { kind: "already" };
  if (code === PURCHASES_ERROR_CODE.PURCHASE_NOT_ALLOWED_ERROR) return { kind: "not_allowed" };
  if (code !== null && OFFLINE.has(code)) return { kind: "offline" };
  return { kind: "failed" };
}

/** The extra scans among what the store answered: the product asked for, by its id, or the id with a purchase option
 *  after it (Google Play's one-time products may carry one). */
function packAmong(products: readonly PurchasesStoreProduct[], id: string): PurchasesStoreProduct | null {
  return products.find((p) => p.identifier === id || p.identifier.startsWith(`${id}:`)) ?? null;
}

function priceOf(pkg: PurchasesPackage, interval: Interval): StorePrice {
  return { interval, price: pkg.product.price, priceText: pkg.product.priceString, perMonthText: interval === "year" ? pkg.product.pricePerMonthString : null };
}

/** `sells`: which store the key sells through on this phone (`sellsHere`), never guessed from the key here. */
export function createPurchaseStore(apiKey: string, sells: SellsHere): PurchaseStore {
  /** Who RevenueCat holds now, by store id, in this run of the app: one package a run, started once. */
  let holding: string | null = null;
  /** The store id of each person this run has met. */
  const storeIds = new Map<string, string>();
  const packages = new Map<Interval, PurchasesPackage>();
  /** The extra scans as read for the person RevenueCat holds; forgotten at a switch, as the plans are. */
  let pack: PurchasesStoreProduct | null = null;

  /** One switch at a time: the page and the app's start asking at once never start RevenueCat twice. */
  let turn: Promise<unknown> = Promise.resolve();
  const hold = (userId: string, ask?: () => Promise<string | null>): Promise<boolean> => {
    const mine = turn.then(() => holdNow(userId, ask));
    turn = mine;
    return mine;
  };
  /** RevenueCat holds this person, by their own store id, or nothing more is asked. */
  const holdNow = async (userId: string, ask?: () => Promise<string | null>): Promise<boolean> => {
    try {
      const storeId = storeIds.get(userId) ?? storeIdNoted(userId) ?? (ask === undefined ? null : await ask());
      if (storeId === null) return false;
      storeIds.set(userId, storeId);
      if (holding === null) {
        Purchases.configure({ apiKey, appUserID: storeId, diagnosticsEnabled: false, automaticDeviceIdentifierCollectionEnabled: false });
        holding = storeId;
      } else if (holding !== storeId) {
        packages.clear();
        pack = null;
        await Purchases.logIn(storeId);
        holding = storeId;
      }
      // Asked of RevenueCat itself, not of our own memory of it.
      return (await Purchases.getAppUserID()) === storeId;
    } catch {
      return false;
    }
  };

  const { seller, test } = sells;
  return {
    name: test ? "the Test Store" : sellerName(seller),
    seller,
    test,
    async prepare(userId, askStoreId) {
      const held = await hold(userId, askStoreId);
      const storeId = storeIds.get(userId);
      if (held && storeId !== undefined) noteUsedHere(userId, storeId);
      return held;
    },
    async prices(userId): Promise<PricesAnswer> {
      if (!(await hold(userId))) return { kind: "offline" };
      try {
        const current = (await Purchases.getOfferings()).current;
        const monthly = current?.monthly ?? null;
        const yearly = current?.annual ?? null;
        if (monthly === null || yearly === null) return { kind: "none" };
        packages.set("month", monthly);
        packages.set("year", yearly);
        return { kind: "ok", monthly: priceOf(monthly, "month"), yearly: priceOf(yearly, "year") };
      } catch (err) {
        const code = codeOf(err);
        return code !== null && OFFLINE.has(code) ? { kind: "offline" } : { kind: "failed" };
      }
    },
    async buy(userId, interval): Promise<BuyAnswer> {
      // The person RevenueCat holds is checked again just before the store's box: never somebody before them.
      if (!(await hold(userId))) return { kind: "offline" };
      // Only a price read for this person: a switch to them forgets the one before.
      const pkg = packages.get(interval);
      if (pkg === undefined) return { kind: "failed" };
      try {
        await Purchases.purchasePackage(pkg);
        return { kind: "bought" };
      } catch (err) {
        return buyAnswerOf(err);
      }
    },
    async packPrice(userId, productId): Promise<PackPriceAnswer> {
      if (!(await hold(userId))) return { kind: "offline" };
      try {
        pack = null; // never one priced earlier, should this one not be read
        const found = packAmong(await Purchases.getProducts([productId], PRODUCT_CATEGORY.NON_SUBSCRIPTION), productId);
        pack = found;
        return found === null ? { kind: "none" } : { kind: "ok", priceText: found.priceString };
      } catch (err) {
        const code = codeOf(err);
        return code !== null && OFFLINE.has(code) ? { kind: "offline" } : { kind: "failed" };
      }
    },
    async buyPack(userId): Promise<BuyAnswer> {
      // As for a plan: the person RevenueCat holds is checked again just before the store's box, and only a price read for
      // this person is bought.
      if (!(await hold(userId))) return { kind: "offline" };
      const product = pack;
      if (product === null) return { kind: "failed" };
      try {
        await Purchases.purchaseStoreProduct(product);
        return { kind: "bought" };
      } catch (err) {
        return buyAnswerOf(err);
      }
    },
    async restore(userId): Promise<RestoreAnswer> {
      if (!(await hold(userId))) return { kind: "offline" };
      try {
        await Purchases.restorePurchases();
        return { kind: "restored" };
      } catch (err) {
        const code = codeOf(err);
        return code !== null && OFFLINE.has(code) ? { kind: "offline" } : { kind: "failed" };
      }
    },
  };
}
