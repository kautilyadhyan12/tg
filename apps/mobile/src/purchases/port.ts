// What the app asks of the store when somebody buys KWAZO Pro (ROADMAP Stage 5 21e-ii), or extra photo scans (21i-ii). The screens use this alone;
// `store.ts` is the one file that talks to RevenueCat's package, and a screen test hands in its own.
//
// Every call names the signed-in person, whom RevenueCat knows by their store id alone (`storeId.ts`), and the store is
// switched to them before anything is read or bought: a purchase is never made, or restored, for whoever used the phone
// before them. The phone's word that it
// bought is never believed: the server asks RevenueCat itself (`POST /v1/subscription/check`).
import { createContext, useContext } from "react";
import type { Seller } from "./words";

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

/** The extra photo scans (21i-ii), as the store sells them to this person: its price in their own money. */
export type PackPriceAnswer =
  | { kind: "ok"; priceText: string }
  /** The store does not sell it here: not set up, or not sold in this Google account's country. */
  | { kind: "none" }
  | { kind: "offline" }
  | { kind: "failed" };

export interface PurchaseStore {
  /** The store's name, as the page says it ("Google Play", "the App Store"). */
  name: string;
  /** The store this phone sells through (41l), whose words the page says: a laptop's Test Store copy names its phone's. */
  seller: Seller;
  /** RevenueCat's Test Store, on a laptop's copy: what it sells is never counted, so the page says so (round one's L6). */
  test: boolean;
  /** Names the signed-in person to the store, switching from anybody before them; always the first call for a person.
   *  `askStoreId`: their store id from the server, asked only where this phone does not hold it yet. False: the store
   *  or the server could not be reached, and nothing else may be asked. */
  prepare(userId: string, askStoreId: () => Promise<string | null>): Promise<boolean>;
  prices(userId: string): Promise<PricesAnswer>;
  buy(userId: string, interval: Interval): Promise<BuyAnswer>;
  restore(userId: string): Promise<RestoreAnswer>;
  /** The price of the extra photo scans the server says are on sale (`productId`), read for this person; it must be read
   *  before `buyPack`. */
  packPrice(userId: string, productId: string): Promise<PackPriceAnswer>;
  /** Buys the extra photo scans last priced, once, for this person. Only the server's count says they were added. */
  buyPack(userId: string): Promise<BuyAnswer>;
}

/** Null where nothing is sold: a build with no key, or with a key of the other phone's store (`seller.ts`). */
export const PurchaseStoreContext = createContext<PurchaseStore | null>(null);

export const usePurchaseStore = (): PurchaseStore | null => useContext(PurchaseStoreContext);
