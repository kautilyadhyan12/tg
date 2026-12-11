// RevenueCat's webhook signature, checked against signatures made outside this code: Python's own
// hmac module, following the Python function on RevenueCat's page ("Webhook Signature Verification
// (HMAC)", revenuecat.com/docs/integrations/webhooks, read 2026-12-11): HMAC-SHA256 of
// `<t>.<raw body>` under the signing secret, `t=<t>,v1=<hex>`, refused outside five minutes.
import { describe, expect, it } from "vitest";
import { revenueCatSignatureTime, verifyRevenueCatSignature } from "../src/modules/storePlans/signature.js";

const SECRET = "kwazo-test-signing-secret-0123"; // a test value, gitleaks:allow
const AT = 1765411200; // 2025-12-11T00:00:00Z
const RAW =
  '{"api_version":"1.0","event":{"id":"CDD3B1C1-7A1E-4B39-9C9F-000000000001","type":"INITIAL_PURCHASE","app_user_id":"5f0c7c0e-6a3b-4f7e-9a51-2d3b4c5d6e7f"}}';
/** Python: hmac.new(secret, b"1765411200." + RAW, sha256).hexdigest() */
const V1 = "c867b9f0d20577ee59a569195cb43bce22b310a003ced2245696fc849f3b59be";
const body = (s: string) => Buffer.from(s, "utf8");

describe("X-RevenueCat-Webhook-Signature, against Python's hmac", () => {
  it.each([
    ["the signature Python made", `t=${String(AT)},v1=${V1}`, SECRET, RAW, true],
    ["with spaces after the comma", `t=${String(AT)}, v1=${V1}`, SECRET, RAW, true],
    ["v1 first", `v1=${V1},t=${String(AT)}`, SECRET, RAW, true],
    ["another secret", `t=${String(AT)},v1=${V1}`, "kwazo-test-signing-secret-0124", RAW, false],
    ["another time in the header", `t=${String(AT + 1)},v1=${V1}`, SECRET, RAW, false],
    ["the body re-spaced", `t=${String(AT)},v1=${V1}`, SECRET, RAW.replace('"type":', '"type": '), false],
    ["a body changed to name another person", `t=${String(AT)},v1=${V1}`, SECRET, RAW.replace("5f0c7c0e", "5f0c7c0f"), false],
    ["a signature in capitals", `t=${String(AT)},v1=${V1.toUpperCase()}`, SECRET, RAW, false],
    ["no v1", `t=${String(AT)}`, SECRET, RAW, false],
    ["no t", `v1=${V1}`, SECRET, RAW, false],
    ["v0 in place of v1", `t=${String(AT)},v0=${V1}`, SECRET, RAW, false],
    ["not a signature", "invalid_header", SECRET, RAW, false],
    ["empty", "", SECRET, RAW, false],
  ])("%s", (_name, header, secret, raw, valid) => {
    expect(verifyRevenueCatSignature(secret, header, body(raw), AT)).toBe(valid);
  });

  it.each([
    ["at once", AT, true],
    ["five minutes later", AT + 300, true],
    ["five minutes and a second later", AT + 301, false],
    ["five minutes earlier (a clock ahead)", AT - 300, true],
    ["an hour later: a replay of a captured message", AT + 3600, false],
  ])("%s", (_name, now, valid) => {
    expect(verifyRevenueCatSignature(SECRET, `t=${String(AT)},v1=${V1}`, body(RAW), now)).toBe(valid);
  });

  it("a missing header is refused", () => {
    expect(verifyRevenueCatSignature(SECRET, undefined, body(RAW), AT)).toBe(false);
  });

  it("the signed bytes are the raw body, not its text re-encoded (Python's signature over UTF-8 bytes)", () => {
    const raw = Buffer.from([0x7b, 0x22, 0x61, 0x22, 0x3a, 0x22, 0xc3, 0xa9, 0x22, 0x7d]); // {"a":"é"}
    const v1 = "e3f18c553f9a92462d6888a59b1613b13c82880d47e8a0808999b236a1ecd778";
    expect(verifyRevenueCatSignature(SECRET, `t=${String(AT)},v1=${v1}`, raw, AT)).toBe(true);
    expect(verifyRevenueCatSignature(SECRET, `t=${String(AT)},v1=${v1}`, Buffer.from('{"a":"e"}'), AT)).toBe(false);
  });

  it("the header's time is read only from RevenueCat's shape", () => {
    expect(revenueCatSignatureTime(`t=${String(AT)},v1=${V1}`)).toBe(AT);
    expect(revenueCatSignatureTime(`t=${String(AT)}`)).toBeNull();
    expect(revenueCatSignatureTime(`t=${String(AT)},v1=abc`)).toBeNull();
    expect(revenueCatSignatureTime(`v1=${V1}`)).toBeNull();
    expect(revenueCatSignatureTime(undefined)).toBeNull();
    expect(revenueCatSignatureTime(`t=${String(AT)},v1=${V1},${"x".repeat(1000)}`)).toBeNull();
  });
});
