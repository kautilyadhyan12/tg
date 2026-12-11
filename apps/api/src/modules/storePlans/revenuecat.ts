// The one call our server makes to RevenueCat (REST API v1, `GET /subscribers/{app_user_id}`,
// revenuecat.com/docs/api-v1/customers, read 2026-12-11): a person's whole record as RevenueCat
// holds it when it answers. Its answer is parsed through `@app/shared` before anything reads it;
// no key, body or answer is ever logged or returned. RevenueCat's SDK is not used on the server.
//
// RevenueCat's page says the call "creates a new customer if it doesn't exist": it is made only for
// a person a signed message named, or one whose plan we already hold, both of whom it knows.
import { revenueCatCustomerSchema, storeUserIdSchema, type RevenueCatCustomer } from "@app/shared";

export const REVENUECAT_BASE_URL = "https://api.revenuecat.com/v1";
const TIMEOUT_MS = 10_000;
/** A person's record is a few kilobytes; an answer past this is not read. */
const MAX_ANSWER_BYTES = 1024 * 1024;

export type CustomerAnswer =
  | { kind: "ok"; customer: RevenueCatCustomer }
  /** No usable answer: a timeout, a network failure, a 429, a 5xx, a refused key or an answer
   *  that does not parse. Asked again later; nothing changes meanwhile. */
  | { kind: "unavailable"; status: number | null; why: "network" | "busy" | "refused" | "unreadable" };

export interface RevenueCatApi {
  customer(userId: string): Promise<CustomerAnswer>;
}

export function createRevenueCatApi(opts: { secretKey: string; fetchImpl?: typeof fetch }): RevenueCatApi {
  const doFetch = opts.fetchImpl ?? fetch;
  return {
    async customer(userId) {
      // An id goes into the path only in our own shape.
      if (!storeUserIdSchema.safeParse(userId).success) return { kind: "unavailable", status: null, why: "refused" };
      let response: Response;
      try {
        response = await doFetch(`${REVENUECAT_BASE_URL}/subscribers/${encodeURIComponent(userId)}`, {
          method: "GET",
          headers: { Authorization: `Bearer ${opts.secretKey}`, Accept: "application/json" },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch {
        return { kind: "unavailable", status: null, why: "network" };
      }
      if (response.status === 429 || response.status >= 500) {
        await response.body?.cancel();
        return { kind: "unavailable", status: response.status, why: "busy" };
      }
      if (response.status !== 200 && response.status !== 201) {
        await response.body?.cancel();
        return { kind: "unavailable", status: response.status, why: "refused" };
      }
      let text: string;
      try {
        text = await response.text();
      } catch {
        return { kind: "unavailable", status: response.status, why: "network" };
      }
      if (text.length > MAX_ANSWER_BYTES) return { kind: "unavailable", status: response.status, why: "unreadable" };
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        return { kind: "unavailable", status: response.status, why: "unreadable" };
      }
      const parsed = revenueCatCustomerSchema.safeParse(json);
      // A 200 we cannot read is no answer, never a plan or the lack of one.
      if (!parsed.success) return { kind: "unavailable", status: response.status, why: "unreadable" };
      return { kind: "ok", customer: parsed.data };
    },
  };
}
