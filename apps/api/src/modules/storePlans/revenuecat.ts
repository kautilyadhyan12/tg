// Our server's two calls to RevenueCat (REST API v1, revenuecat.com/docs/api-v1/customers, read 2026-12-11
// and 2026-12-13): `GET /subscribers/{app_user_id}`, a person's whole record as RevenueCat holds it when it
// answers, and `DELETE /subscribers/{app_user_id}`, once their account is removed for good (21e-ii). Every
// answer is parsed through `@app/shared` before anything reads it; no key, body or answer is ever logged or
// returned. RevenueCat's SDK is not used on the server.
//
// RevenueCat's page says the read "creates a new customer if it doesn't exist": it is made only for a
// person a signed message named, one whose plan we already hold, or one signed in on the phone asking for
// their own plan after buying (21e-ii), whom the phone has already named to RevenueCat; never for an account
// removed for good (`repo.personExists`).
import { revenueCatCustomerSchema, revenueCatDeleteAnswerSchema, storeUserIdSchema, type RevenueCatCustomer } from "@app/shared";

export const REVENUECAT_BASE_URL = "https://api.revenuecat.com/v1";
const TIMEOUT_MS = 10_000;
/** A person's record is a few kilobytes; an answer past this is not read. */
const MAX_ANSWER_BYTES = 1024 * 1024;

export type CustomerAnswer =
  | { kind: "ok"; customer: RevenueCatCustomer }
  /** No usable answer: a timeout, a network failure, a 429, a 5xx, a refused key or an answer
   *  that does not parse. Asked again later; nothing changes meanwhile. */
  | { kind: "unavailable"; status: number | null; why: "network" | "busy" | "refused" | "unreadable" };

/** `gone`: RevenueCat took the deletion (200), or holds no such customer (404: "After a `200`, treat a `404`
 *  as confirmation that the customer no longer exists", api-v1/customers, read 2026-12-13). */
export type ForgetAnswer = { kind: "gone" } | { kind: "unavailable"; status: number | null; why: "network" | "busy" | "refused" };

export interface RevenueCatApi {
  customer(userId: string): Promise<CustomerAnswer>;
  /** `DELETE /subscribers/{app_user_id}`: "Permanently deletes a customer" (21e-ii), once their account is
   *  removed for good. */
  forget(userId: string): Promise<ForgetAnswer>;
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
    async forget(userId) {
      if (!storeUserIdSchema.safeParse(userId).success) return { kind: "unavailable", status: null, why: "refused" };
      let response: Response;
      try {
        response = await doFetch(`${REVENUECAT_BASE_URL}/subscribers/${encodeURIComponent(userId)}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${opts.secretKey}`, Accept: "application/json" },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch {
        return { kind: "unavailable", status: null, why: "network" };
      }
      if (response.status === 404) {
        await response.body?.cancel();
        return { kind: "gone" };
      }
      if (response.status === 200) {
        let text: string;
        try {
          text = await response.text();
        } catch {
          return { kind: "unavailable", status: response.status, why: "network" };
        }
        let json: unknown = null;
        try {
          json = text.length > MAX_ANSWER_BYTES ? null : JSON.parse(text);
        } catch {
          json = null;
        }
        // Only RevenueCat's own "accepted" is taken as gone; anything else is asked again later.
        return revenueCatDeleteAnswerSchema.safeParse(json).data?.deleted === true ? { kind: "gone" } : { kind: "unavailable", status: 200, why: "busy" };
      }
      await response.body?.cancel();
      if (response.status === 429 || response.status >= 500) return { kind: "unavailable", status: response.status, why: "busy" };
      return { kind: "unavailable", status: response.status, why: "refused" };
    },
  };
}
