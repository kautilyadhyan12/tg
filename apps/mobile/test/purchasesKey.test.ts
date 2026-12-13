// RevenueCat's public key, per build (ROADMAP Stage 5 21e-ii): a laptop's copy takes the Test Store's from the laptop's
// own file, never from git; the store's app never takes one (RevenueCat's Test Store sells for nothing).
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { phoneAppExtraSchema } from "@app/shared";
import { describe, expect, it } from "vitest";
import { testStoreKey } from "../app.config";

const home = (key: string | null) => {
  const dir = mkdtempSync(join(tmpdir(), "kwazo-home-"));
  if (key !== null) {
    mkdirSync(join(dir, ".kwazo"));
    writeFileSync(join(dir, ".kwazo", "revenuecat-test-key.txt"), `${key}\n`);
  }
  return dir;
};

describe("the Test Store's key for a laptop's copy", () => {
  it("is read from the laptop's own file, or the setting, which wins", () => {
    expect(testStoreKey({}, home("test_FromTheLaptopFile01"))).toBe("test_FromTheLaptopFile01");
    expect(testStoreKey({ REVENUECAT_TEST_KEY: "test_FromTheSetting0001" }, home("test_FromTheLaptopFile01"))).toBe("test_FromTheSetting0001");
  });

  it("none: the copy sells nothing", () => {
    expect(testStoreKey({}, home(null))).toBeNull();
  });

  it.each([["Google Play's key", "goog_NotATestKey000001"], ["a secret key", "sk_NeverInAnApp000001"], ["words", "my key"]])("refuses %s, never guesses", (_name, key) => {
    expect(() => testStoreKey({}, home(key))).toThrow(/Test Store key/);
  });
});

describe("the app's settings", () => {
  const store = { apiUrl: "https://api.getkwazo.com", webUrl: "https://getkwazo.com" };
  it("the store's app sells through Google Play's key, never the Test Store's", () => {
    expect(phoneAppExtraSchema.safeParse({ ...store, purchasesKey: "goog_StoreKey0000000001" }).success).toBe(true);
    expect(phoneAppExtraSchema.safeParse({ ...store, purchasesKey: "test_TestStore000000001" }).success).toBe(false);
    expect(phoneAppExtraSchema.safeParse({ ...store, purchasesKey: "sk_SecretKey0000000001" }).success).toBe(false);
  });

  it("a laptop's copy may sell through the Test Store", () => {
    expect(phoneAppExtraSchema.safeParse({ copyName: "Feature 1", apiUrl: "http://localhost:3000", purchasesKey: "test_TestStore000000001" }).success).toBe(true);
  });
});

describe("the store's own app", () => {
  it("sells through Google Play's public key, and its settings pass the app's own check", async () => {
    const { STORE, storeConfig } = await import("../app.config");
    const config = storeConfig({ KWAZO_VERSION_CODE: "500000" }, [STORE.applicationId]);
    expect(config.extra?.["purchasesKey"]).toMatch(/^goog_/);
    expect(phoneAppExtraSchema.safeParse(config.extra).success).toBe(true);
  });
});
