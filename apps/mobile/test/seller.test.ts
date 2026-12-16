// Which store a phone sells through, by RevenueCat's public key (ROADMAP Stage 5 41l). RevenueCat's keys are named by
// their store: `goog_` Google Play's, `appl_` the App Store's, `test_` its Test Store's (RevenueCat's API keys page, the
// keys Kd made: `app.config.ts` STORE.purchasesKey and `~/.kwazo/revenuecat-test-key.txt`). A key of the other phone's
// store, or one RevenueCat gives other stores (`amzn_`, Amazon's), sells nothing: refused, never guessed.
import { describe, expect, it } from "vitest";
import { sellsHere } from "../src/purchases/seller";

describe("which store a phone sells through", () => {
  it.each([
    // name, key, phone, what it sells through
    ["Android with Google Play's key", "goog_KeyForTheSuite01", "android", { seller: "google_play", test: false }],
    ["an iPhone with the App Store's key", "appl_KeyForTheSuite01", "ios", { seller: "app_store", test: false }],
    ["a laptop's Android copy, the Test Store", "test_KeyForTheSuite01", "android", { seller: "google_play", test: true }],
    ["a copy on an iPhone, the Test Store", "test_KeyForTheSuite01", "ios", { seller: "app_store", test: true }],
    // The other phone's key: nothing is sold rather than a sale opened on the wrong store.
    ["an iPhone with Google Play's key", "goog_KeyForTheSuite01", "ios", null],
    ["Android with the App Store's key", "appl_KeyForTheSuite01", "android", null],
    ["Amazon's key", "amzn_KeyForTheSuite01", "android", null],
    ["a secret key, which never belongs in an app", "sk_KeyForTheSuite0001", "ios", null],
    ["no key", undefined, "ios", null],
    ["a phone of neither kind", "test_KeyForTheSuite01", "web", null],
  ])("%s", (_name, key, os, sells) => {
    expect(sellsHere(key, os)).toEqual(sells);
  });
});
