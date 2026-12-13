// RevenueCat's webhook signature (revenuecat.com/docs/integrations/webhooks, "Webhook Signature
// Verification (HMAC)", read 2026-12-11): `X-RevenueCat-Webhook-Signature: t=<unix seconds>,v1=<hex>`,
// the HMAC-SHA256 of `<t>.<raw body>` under the integration's signing secret, computed over "the raw
// request body bytes, exactly as received". RevenueCat signs every delivery anew, retries included,
// so a five-minute window covers only clock skew and the request's own time, as its page says.
import { createHmac, timingSafeEqual } from "node:crypto";

export const REVENUECAT_SIGNATURE_HEADER = "x-revenuecat-webhook-signature";
export const REVENUECAT_SIGNATURE_TOLERANCE_SECONDS = 300;

/** The header's time, when the header has RevenueCat's shape; null otherwise. */
export function revenueCatSignatureTime(header: string | undefined): number | null {
  if (header === undefined || header.length > 1000) return null;
  const t = /(?:^|,)\s*t=(\d{1,12})\s*(?:,|$)/.exec(header)?.[1];
  return t === undefined || !/(?:^|,)\s*v1=[0-9a-f]{64}\s*(?:,|$)/.test(header) ? null : Number(t);
}

export function verifyRevenueCatSignature(
  secret: string,
  header: string | undefined,
  rawBody: Buffer,
  nowSeconds: number,
): boolean {
  if (header === undefined || header.length > 1000) return false;
  let t: string | null = null;
  const signatures: Buffer[] = [];
  for (const part of header.split(",")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const key = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (key === "t") t = value;
    else if (key === "v1" && /^[0-9a-f]{64}$/.test(value)) signatures.push(Buffer.from(value, "hex"));
  }
  if (t === null || !/^\d{1,12}$/.test(t) || signatures.length === 0) return false;
  if (Math.abs(nowSeconds - Number(t)) > REVENUECAT_SIGNATURE_TOLERANCE_SECONDS) return false;
  const expected = createHmac("sha256", secret)
    .update(Buffer.concat([Buffer.from(`${t}.`, "utf8"), rawBody]))
    .digest();
  return signatures.some((signature) => timingSafeEqual(signature, expected));
}
