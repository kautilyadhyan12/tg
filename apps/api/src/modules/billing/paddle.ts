// The calls our server makes to Paddle's API (developer.paddle.com, API version 1, read
// 2026-09-24). Every reply is parsed through `@app/shared` before anything reads it, and
// no body, key or customer detail is ever logged or returned. Paddle's SDK is not used:
// these are a few plain requests, and Paddle's types stay inside this file.
//
// The API key needs, besides what 1a's calls use, `customer_portal_session.write` for
// Paddle's own page (1c-i); without it Paddle answers 403 and the button says paying
// online isn't available (found on Kd's sandbox key, 2026-09-24). A size change (1c-ii)
// needs `subscription.write`, and placing a new plan `customer.read` (who paid; Kd's sandbox key
// has it, 2026-10-01).
import {
  paddleAdjustmentSchema,
  paddleCustomerIdSchema,
  paddleCustomerSchema,
  paddleEnvelope,
  paddleErrorSchema,
  paddleListEnvelope,
  paddlePortalSessionSchema,
  paddlePriceIdSchema,
  paddlePriceSchema,
  paddleProductSchema,
  paddleSubscriptionIdSchema,
  paddleSubscriptionPreviewSchema,
  paddleSubscriptionSchema,
  paddleTransactionIdSchema,
  paddleTransactionSchema,
  type PaddleCustomer,
  type PaddlePortalSession,
  type PaddlePrice,
  type PaddleSubscription,
  type PaddleSubscriptionPreview,
  type PaddleTransaction,
} from "@app/shared";
import type { z } from "zod";

export type PaddleEnvironment = "sandbox" | "production";

export type PaddleResult<T> =
  | { kind: "ok"; value: T }
  | { kind: "not_found" }
  /** Paddle understood and said no (a 4xx other than 404 and 429). */
  | { kind: "refused"; status: number; code: string }
  /** No clear answer: a timeout, a network failure, a 429 or a 5xx. Try again later. */
  | { kind: "unavailable"; status: number | null };

/** A new owner's plan chosen before the handed-over plan it follows ends (4b-vi-a): Paddle saves
 *  the card and charges nothing for `trialDays`, then the plan's month. Paddle keeps a trial on the
 *  price, so the checkout carries a price of its own — the plan's amount, tax and month — marked
 *  with the plan's code. Tried on Paddle's sandbox 2026-10-21: the window charges 0, and the
 *  first charge then moves to the second asked. */
export interface TrialCheckout {
  trialDays: number;
  planCode: string;
  productId: string;
  name: string;
  amountMinor: number;
  currency: string;
}

/** How Paddle bills a change of items: at once for the rest of the month, or not at all
 *  (the only mode Paddle allows during a trial). */
export type ProrationMode = "prorated_immediately" | "do_not_bill";

export interface PaddleApi {
  createTransaction(input: { priceId: string; customData: Record<string, string>; trial?: TrialCheckout }): Promise<PaddleResult<PaddleTransaction>>;
  getTransaction(id: string): Promise<PaddleResult<PaddleTransaction>>;
  cancelTransaction(id: string): Promise<PaddleResult<null>>;
  getSubscription(id: string): Promise<PaddleResult<PaddleSubscription>>;
  /** A subscription's transactions, 30 of them: from the oldest, among which is the checkout that made it, or from the newest, for
   *  what it has paid since some day. */
  listSubscriptionTransactions(subscriptionId: string, from?: "oldest" | "newest"): Promise<PaddleResult<PaddleTransaction[]>>;
  cancelSubscriptionNow(id: string): Promise<PaddleResult<null>>;
  /** Who paid: the customer's email (needs the key's `customer.read`). */
  getCustomer(id: string): Promise<PaddleResult<PaddleCustomer>>;
  refundTransaction(id: string, reason: string): Promise<PaddleResult<null>>;
  /** A short-lived sign-in to Paddle's customer portal for one customer, with deep links
   *  for these subscriptions. Its links are never logged or kept. */
  createPortalSession(customerId: string, subscriptionIds: readonly string[]): Promise<PaddleResult<PaddlePortalSession>>;
  /** What moving the subscription to this one price would charge, without changing it. */
  previewPriceChange(subscriptionId: string, priceId: string, mode: ProrationMode): Promise<PaddleResult<PaddleSubscriptionPreview>>;
  /** Move the subscription to this one price. If the charge fails, Paddle changes nothing. */
  changePrice(subscriptionId: string, priceId: string, mode: ProrationMode): Promise<PaddleResult<PaddleSubscription>>;
  /** A catalogue price (`tools/paddle-prices.ts` reads its name; a following plan's checkout copies its product and name). */
  getPrice(id: string): Promise<PaddleResult<PaddlePrice>>;
  /** Move a trialing subscription's first charge to `at` (only `do_not_bill` is allowed). */
  moveTrialEnd(subscriptionId: string, at: string): Promise<PaddleResult<PaddleSubscription>>;
  /** End a subscription's trial now: Paddle charges the first payment at once. */
  activateTrial(subscriptionId: string): Promise<PaddleResult<PaddleSubscription>>;
  /** Stop a subscription renewing: it ends with the month already paid (4b-iii-a). */
  cancelAtPeriodEnd(subscriptionId: string): Promise<PaddleResult<PaddleSubscription>>;
  /** Take back a cancel waiting for the month's end: the subscription renews again (1g). */
  removeScheduledCancel(subscriptionId: string): Promise<PaddleResult<PaddleSubscription>>;
}

/** The catalogue calls `tools/paddle-prices.ts` makes. */
export interface PaddleCatalogueApi {
  /** The name Paddle shows at checkout; never the amount (a new price is a new row). */
  renamePrice(id: string, name: string): Promise<PaddleResult<PaddlePrice>>;
  createProduct(input: { name: string; description: string }): Promise<PaddleResult<{ id: string }>>;
  createPrice(input: {
    productId: string;
    description: string;
    name: string;
    amountMinor: number;
    currency: string;
    interval: "month" | "year";
    customData: Record<string, string>;
  }): Promise<PaddleResult<PaddlePrice>>;
}

export const PADDLE_TIMEOUT_MS = 10_000;

/** The countries whose address Paddle takes only with a postcode (`uses_postal_code` in its
 *  `GET /countries`, read 2026-09-30). Given one without a postcode, Paddle's window drops the
 *  whole address and guesses the country from where the payer is. */
export const PADDLE_POSTCODE_COUNTRIES: ReadonlySet<string> = new Set(["AU", "CA", "DE", "ES", "FR", "GB", "IN", "IT", "NL", "US"]);

/** The country Paddle's window can be given for a gym: its own, unless Paddle needs a postcode with it. */
export function paddleWindowCountry(country: string | null): string | null {
  if (country === null || !/^[A-Z]{2}$/.test(country) || PADDLE_POSTCODE_COUNTRIES.has(country)) return null;
  return country;
}

export function paddleBaseUrl(environment: PaddleEnvironment): string {
  return environment === "sandbox" ? "https://sandbox-api.paddle.com" : "https://api.paddle.com";
}

export function createPaddleApi(opts: {
  apiKey: string;
  environment: PaddleEnvironment;
  fetchImpl?: typeof fetch;
}): PaddleApi & PaddleCatalogueApi {
  const doFetch = opts.fetchImpl ?? fetch;
  const base = paddleBaseUrl(opts.environment);

  async function call<T extends z.ZodType>(
    method: "GET" | "POST" | "PATCH",
    path: string,
    schema: T,
    body?: unknown,
  ): Promise<PaddleResult<z.infer<T>>> {
    let response: Response;
    try {
      response = await doFetch(`${base}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${opts.apiKey}`,
          "Content-Type": "application/json",
          "Paddle-Version": "1",
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(PADDLE_TIMEOUT_MS),
      });
    } catch {
      return { kind: "unavailable", status: null };
    }
    let json: unknown = null;
    try {
      json = await response.json();
    } catch {
      json = null;
    }
    if (response.status === 404) return { kind: "not_found" };
    if (response.status === 429 || response.status >= 500) return { kind: "unavailable", status: response.status };
    if (!response.ok) {
      const error = paddleErrorSchema.safeParse(json);
      return { kind: "refused", status: response.status, code: error.success ? error.data.error.code : "unknown" };
    }
    const parsed = schema.safeParse(json);
    // A 2xx we cannot read is treated as no answer, never as a success.
    if (!parsed.success) return { kind: "unavailable", status: response.status };
    return { kind: "ok", value: parsed.data };
  }

  const unwrap = <T>(result: PaddleResult<{ data: T }>): PaddleResult<T> =>
    result.kind === "ok" ? { kind: "ok", value: result.value.data } : result;
  const ignore = <T>(result: PaddleResult<T>): PaddleResult<null> => (result.kind === "ok" ? { kind: "ok", value: null } : result);

  // Ids go into a path only in Paddle's own shape.
  const txnPath = (id: string) => (paddleTransactionIdSchema.safeParse(id).success ? `/transactions/${id}` : null);
  const subPath = (id: string) => (paddleSubscriptionIdSchema.safeParse(id).success ? `/subscriptions/${id}` : null);

  return {
    async createTransaction(input) {
      const trial = input.trial;
      const item =
        trial === undefined
          ? { price_id: input.priceId, quantity: 1 }
          : {
              quantity: 1,
              price: {
                product_id: trial.productId,
                description: `${trial.planCode}, from when the plan before it ends`,
                name: trial.name,
                unit_price: { amount: String(trial.amountMinor), currency_code: trial.currency },
                billing_cycle: { interval: "month", frequency: 1 },
                trial_period: { interval: "day", frequency: trial.trialDays },
                // Tax is added on top where the law asks (Kd, RULINGS 2026-09-24).
                tax_mode: "external",
                quantity: { minimum: 1, maximum: 1 },
                custom_data: { plan_code: trial.planCode },
              },
            };
      return unwrap(
        await call("POST", "/transactions", paddleEnvelope(paddleTransactionSchema), {
          items: [item],
          collection_mode: "automatic",
          custom_data: input.customData,
        }),
      );
    },
    async getTransaction(id) {
      const path = txnPath(id);
      if (path === null) return { kind: "not_found" };
      return unwrap(await call("GET", `${path}?include=adjustments`, paddleEnvelope(paddleTransactionSchema)));
    },
    async cancelTransaction(id) {
      const path = txnPath(id);
      if (path === null) return { kind: "not_found" };
      return ignore(await call("PATCH", path, paddleEnvelope(paddleTransactionSchema), { status: "canceled" }));
    },
    async getSubscription(id) {
      const path = subPath(id);
      if (path === null) return { kind: "not_found" };
      return unwrap(await call("GET", path, paddleEnvelope(paddleSubscriptionSchema)));
    },
    async listSubscriptionTransactions(subscriptionId, from = "oldest") {
      if (!paddleSubscriptionIdSchema.safeParse(subscriptionId).success) return { kind: "not_found" };
      const query = new URLSearchParams({ subscription_id: subscriptionId, order_by: `id[${from === "newest" ? "DESC" : "ASC"}]`, per_page: "30" });
      return unwrap(await call("GET", `/transactions?${query.toString()}`, paddleListEnvelope(paddleTransactionSchema)));
    },
    async cancelSubscriptionNow(id) {
      const path = subPath(id);
      if (path === null) return { kind: "not_found" };
      return ignore(await call("POST", `${path}/cancel`, paddleEnvelope(paddleSubscriptionSchema), { effective_from: "immediately" }));
    },
    async getCustomer(id) {
      if (!paddleCustomerIdSchema.safeParse(id).success) return { kind: "not_found" };
      return unwrap(await call("GET", `/customers/${id}`, paddleEnvelope(paddleCustomerSchema)));
    },
    async refundTransaction(id, reason) {
      if (!paddleTransactionIdSchema.safeParse(id).success) return { kind: "not_found" };
      return ignore(
        await call("POST", "/adjustments", paddleEnvelope(paddleAdjustmentSchema), {
          action: "refund",
          type: "full",
          transaction_id: id,
          reason,
        }),
      );
    },
    async createPortalSession(customerId, subscriptionIds) {
      if (!paddleCustomerIdSchema.safeParse(customerId).success) return { kind: "not_found" };
      if (!subscriptionIds.every((id) => paddleSubscriptionIdSchema.safeParse(id).success)) return { kind: "not_found" };
      return unwrap(
        await call("POST", `/customers/${customerId}/portal-sessions`, paddleEnvelope(paddlePortalSessionSchema), {
          subscription_ids: [...subscriptionIds],
        }),
      );
    },
    async previewPriceChange(subscriptionId, priceId, mode) {
      const path = subPath(subscriptionId);
      if (path === null || !paddlePriceIdSchema.safeParse(priceId).success) return { kind: "not_found" };
      return unwrap(
        await call("PATCH", `${path}/preview`, paddleEnvelope(paddleSubscriptionPreviewSchema), {
          items: [{ price_id: priceId, quantity: 1 }],
          proration_billing_mode: mode,
          on_payment_failure: "prevent_change",
        }),
      );
    },
    async changePrice(subscriptionId, priceId, mode) {
      const path = subPath(subscriptionId);
      if (path === null || !paddlePriceIdSchema.safeParse(priceId).success) return { kind: "not_found" };
      return unwrap(
        await call("PATCH", path, paddleEnvelope(paddleSubscriptionSchema), {
          items: [{ price_id: priceId, quantity: 1 }],
          proration_billing_mode: mode,
          on_payment_failure: "prevent_change",
        }),
      );
    },
    async moveTrialEnd(subscriptionId, at) {
      const path = subPath(subscriptionId);
      if (path === null) return { kind: "not_found" };
      return unwrap(
        await call("PATCH", path, paddleEnvelope(paddleSubscriptionSchema), { next_billed_at: at, proration_billing_mode: "do_not_bill" }),
      );
    },
    async activateTrial(subscriptionId) {
      const path = subPath(subscriptionId);
      if (path === null) return { kind: "not_found" };
      return unwrap(await call("POST", `${path}/activate`, paddleEnvelope(paddleSubscriptionSchema)));
    },
    async cancelAtPeriodEnd(subscriptionId) {
      const path = subPath(subscriptionId);
      if (path === null) return { kind: "not_found" };
      return unwrap(await call("POST", `${path}/cancel`, paddleEnvelope(paddleSubscriptionSchema), { effective_from: "next_billing_period" }));
    },
    async removeScheduledCancel(subscriptionId) {
      const path = subPath(subscriptionId);
      if (path === null) return { kind: "not_found" };
      return unwrap(await call("PATCH", path, paddleEnvelope(paddleSubscriptionSchema), { scheduled_change: null }));
    },
    async getPrice(id) {
      if (!/^pri_[a-z\d]{26}$/.test(id)) return { kind: "not_found" };
      return unwrap(await call("GET", `/prices/${id}`, paddleEnvelope(paddlePriceSchema)));
    },
    async renamePrice(id, name) {
      if (!/^pri_[a-z\d]{26}$/.test(id)) return { kind: "not_found" };
      return unwrap(await call("PATCH", `/prices/${id}`, paddleEnvelope(paddlePriceSchema), { name }));
    },
    async createProduct(input) {
      return unwrap(
        await call("POST", "/products", paddleEnvelope(paddleProductSchema), {
          name: input.name,
          description: input.description,
          tax_category: "standard",
        }),
      );
    },
    async createPrice(input) {
      return unwrap(
        await call("POST", "/prices", paddleEnvelope(paddlePriceSchema), {
          product_id: input.productId,
          description: input.description,
          name: input.name,
          unit_price: { amount: String(input.amountMinor), currency_code: input.currency },
          billing_cycle: { interval: input.interval, frequency: 1 },
          // Tax is added on top where the law asks (Kd, RULINGS 2026-09-24).
          tax_mode: "external",
          quantity: { minimum: 1, maximum: 1 },
          custom_data: input.customData,
        }),
      );
    },
  };
}
