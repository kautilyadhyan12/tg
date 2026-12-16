// Which store this phone sells KWAZO Pro and extra photo scans through, by RevenueCat's public key (ROADMAP Stage 5 41l).
// RevenueCat gives each store its own key: Google Play's starts `goog_`, the App Store's `appl_`, and its Test Store's
// `test_`, which a laptop's copy uses on either phone. A key of the other phone's store sells nothing here: refused,
// never guessed, so an iPhone never opens a sale on Google's key, nor Android on Apple's. Pure; `test/seller.test.ts`.
import { sellerOfPhone, type Seller } from "./words";

export interface SellsHere {
  seller: Seller;
  /** RevenueCat's Test Store: what it sells is never counted (21e-ii). */
  test: boolean;
}

export function sellsHere(key: string | undefined, os: string): SellsHere | null {
  if (key === undefined || (os !== "android" && os !== "ios")) return null;
  const seller = sellerOfPhone(os);
  if (key.startsWith("test_")) return { seller, test: true };
  if (key.startsWith("goog_")) return seller === "google_play" ? { seller, test: false } : null;
  if (key.startsWith("appl_")) return seller === "app_store" ? { seller, test: false } : null;
  return null;
}
