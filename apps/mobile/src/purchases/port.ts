// What the app asks of the store when somebody buys KWAZO Pro (ROADMAP Stage 5 21e-ii). The screens use this alone;
// `store.ts` is the one file that talks to RevenueCat's package, and a screen test hands in its own.
//
// Every call names the signed-in person by their own id, and the store is switched to them before anything is read or
// bought: a purchase is never made, or restored, for whoever used the phone before them. The phone's word that it
// bought is never believed: the server asks RevenueCat itself (`POST /v1/subscription/check`).
import { createContext, useContext } from "react";

export type Interval = "month" | "year";

export interface StorePrice {
  interval: Interval;
  /** In the person's own money, as the store charges it. */
  price: number;
  priceText: string;
  /** What a year comes to a month, in the store's own words ("$5.83"); null where the store gives none. */
  perMonthText: string | null;
}

export type PricesAnswer =
  | { kind: "ok"; monthly: StorePrice; yearly: StorePrice }
  /** The store sells nothing here: not set up for this app, or this phone's store has neither plan. */
  | { kind: "none" }
  | { kind: "offline" }
  | { kind: "failed" };

export type BuyAnswer =
  | { kind: "bought" }
  /** Closed by the person: nothing happened. */
  | { kind: "cancelled" }
  /** Google Play is waiting for a payment made another way (cash, a bank): KWAZO Pro starts once it goes through. */
  | { kind: "pending" }
  /** This store account already pays for KWAZO Pro: Restore purchases brings it here. */
  | { kind: "already" }
  | { kind: "not_allowed" }
  | { kind: "offline" }
  | { kind: "failed" };

export type RestoreAnswer = { kind: "restored" } | { kind: "offline" } | { kind: "failed" };

export interface PurchaseStore {
  /** The store's name, as the page says it ("Google Play"). */
  name: string;
  /** RevenueCat's Test Store, on a laptop's copy: what it sells is never counted, so the page says so (round one's L6). */
  test: boolean;
  /** Names the signed-in person to the store, by their own id, switching from anybody before them. False: the store
   *  could not be reached, and nothing else may be asked. */
  prepare(userId: string): Promise<boolean>;
  prices(userId: string): Promise<PricesAnswer>;
  buy(userId: string, interval: Interval): Promise<BuyAnswer>;
  restore(userId: string): Promise<RestoreAnswer>;
}

/** Null where nothing is sold: an iPhone until it sells through the App Store (41l), or a build with no key. */
export const PurchaseStoreContext = createContext<PurchaseStore | null>(null);

export const usePurchaseStore = (): PurchaseStore | null => useContext(PurchaseStoreContext);
