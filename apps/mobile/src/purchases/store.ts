// The one file that talks to RevenueCat's package (ROADMAP Stage 5 21e-ii; react-native-purchases 11.1.0, its own
// types read in the installed package, 2026-12-13). An adapter: the package's shapes stop here.
//
// The rules it keeps (rulings/2026-12-13-21e-ii.md):
// - RevenueCat is started only for a person, by their own id: never with no id, so no purchase is ever made under a
//   nameless one, which RevenueCat would merge into, or move away from, the person who paid.
// - It is never signed out. RevenueCat's sign-out makes a nameless id, and with the project's "transfer" setting a
//   nameless id that restores takes the purchase from the person who paid. The next person to sign in is switched to
//   by their own id (`logIn`) before anything of theirs is read or bought.
// - Right before Google's box opens, RevenueCat must hold this person's id; otherwise nothing is bought.
// - Nothing is sent to RevenueCat that it does not need: no diagnostics, no device ids for advertising partners.
import Purchases, { PURCHASES_ERROR_CODE, type PurchasesPackage } from "react-native-purchases";
import type { BuyAnswer, Interval, PricesAnswer, PurchaseStore, RestoreAnswer, StorePrice } from "./port";
import { noteUsedHere } from "./usedHere";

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

function priceOf(pkg: PurchasesPackage, interval: Interval): StorePrice {
  return { interval, price: pkg.product.price, priceText: pkg.product.priceString, perMonthText: interval === "year" ? pkg.product.pricePerMonthString : null };
}

export function createPurchaseStore(apiKey: string): PurchaseStore {
  /** Who RevenueCat holds now, in this run of the app: one package a run, started once. */
  let holding: string | null = null;
  const packages = new Map<Interval, PurchasesPackage>();

  /** One switch at a time: the page and the app's start asking at once never start RevenueCat twice. */
  let turn: Promise<unknown> = Promise.resolve();
  const hold = (userId: string): Promise<boolean> => {
    const mine = turn.then(() => holdNow(userId));
    turn = mine;
    return mine;
  };
  /** RevenueCat holds this person, by their own id, or nothing more is asked. */
  const holdNow = async (userId: string): Promise<boolean> => {
    try {
      if (holding === null) {
        Purchases.configure({ apiKey, appUserID: userId, diagnosticsEnabled: false, automaticDeviceIdentifierCollectionEnabled: false });
        holding = userId;
      } else if (holding !== userId) {
        packages.clear();
        await Purchases.logIn(userId);
        holding = userId;
      }
      // Asked of RevenueCat itself, not of our own memory of it.
      return (await Purchases.getAppUserID()) === userId;
    } catch {
      return false;
    }
  };

  const test = apiKey.startsWith("test_");
  return {
    name: test ? "the Test Store" : "Google Play",
    test,
    async prepare(userId) {
      const held = await hold(userId);
      if (held) noteUsedHere(userId);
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
      // The person RevenueCat holds is checked again just before Google's box: never somebody before them.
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
