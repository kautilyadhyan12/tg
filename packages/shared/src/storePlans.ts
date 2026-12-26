// A person's own plan bought through Google Play (ROADMAP Stage 5 21e-i; Kd, 2026-12-05,
// rulings/2026-12-05-21e-plan.md): what the stores charge is in `storePrices.ts`. RevenueCat reads the store
// for us and tells our server; the server then asks RevenueCat for the person's plan itself and
// never acts on the message's own words (RevenueCat, "Set up RevenueCat webhooks", read
// 2026-12-11: "we recommend calling the GET /subscribers REST API endpoint after receiving any
// webhook"). These are the shapes of what RevenueCat sends and answers, read that day at
// revenuecat.com/docs (integrations/webhooks/event-types-and-fields, api-v1/customer-info-model).
import { z } from "zod";

/** The entitlement the plan page sells (spec Part 6 §7). */
export const STORE_ENTITLEMENT = "pro";

export type StorePlanCode = "pro_us_m" | "pro_us_y";

/** Each store's products, each with the plan it is (the codes `db/seed.ts` writes), by the name that
 *  store sells it under. Play Console holds one subscription, `kwazo_pro`, with the two base plans, written
 *  here with the plan after a colon; RevenueCat's answer sends the two apart (`storePlanCode`). The App Store (41l) has no base plans: App Store Connect holds two subscriptions in one group,
 *  KWAZO Pro, each named by its own product id. A product counts only from the store that sells it, and
 *  a product not here grants nothing. */
export const STORE_PLAN_PRODUCTS = {
  play_store: new Map<string, StorePlanCode>([
    ["kwazo_pro:monthly", "pro_us_m"],
    ["kwazo_pro:yearly", "pro_us_y"],
  ]),
  app_store: new Map<string, StorePlanCode>([
    ["kwazo_pro_monthly", "pro_us_m"],
    ["kwazo_pro_yearly", "pro_us_y"],
  ]),
} as const;

/** The plan a store's product is: one that store sells, or Kd's gift from RevenueCat's dashboard; null
 *  for anything else, whatever its name. `basePlan`: Google Play's base plan, which RevenueCat's messages
 *  join to the product ("premium_sub:p1m") and its answer sends apart ("the identifier without the suffix
 *  (e.g. premium_sub), and the plan is returned separately in product_plan_identifier (e.g. p1m)", its event
 *  fields page, read 2026-12-25). The answer is what the server reads, so a Google purchase read without it
 *  is no plan at all (21e-v). An App Store product is known by its id alone. */
export function storePlanCode(store: string | null | undefined, productId: string, basePlan?: string | null): StorePlanCode | null {
  if (store === "play_store") return STORE_PLAN_PRODUCTS.play_store.get(basePlan === null || basePlan === undefined ? productId : `${productId}:${basePlan}`) ?? null;
  if (store === "app_store") return STORE_PLAN_PRODUCTS.app_store.get(productId) ?? null;
  if (store === "promotional") return promotionalPlanCode(productId);
  return null;
}

/** A plan Kd gives from RevenueCat's dashboard (a "promotional" grant, named
 *  `rc_promo_<entitlement>_<duration>`): a year's or longer counts as the yearly plan, any shorter
 *  one as the monthly. A lifetime grant has no end and grants nothing here. */
export function promotionalPlanCode(productId: string): StorePlanCode | null {
  const match = /^rc_promo_pro_([a-z_]+)$/.exec(productId);
  const duration = match?.[1];
  if (duration === undefined || duration === "lifetime") return null;
  return duration === "yearly" ? "pro_us_y" : "pro_us_m";
}

/** The id a person is known by at RevenueCat: their own store id, a random one the server makes for this alone
 *  (`store_people`, 21e-v), as Postgres writes it, and never their KWAZO id. RevenueCat's public key is inside every
 *  copy of the app, and with it anybody who knows an id can read and write that customer's record; a KWAZO id is
 *  shown to other members (a board, a post), a store id to its own person alone. RevenueCat's ids are
 *  case-sensitive, so an id in capitals, or RevenueCat's own `$RCAnonymousID:…`, is never ours. */
export const storeIdSchema = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);

const appUserIds = z.array(z.string().max(200)).max(100).nullish();

/** A webhook body: `{ api_version, event }`. Only the event's id and type and the people it names
 *  are read; whatever else it says, the worker asks RevenueCat. "Retries reuse the same id". */
export const revenueCatWebhookBodySchema = z
  .object({
    api_version: z.string().max(20).optional(),
    event: z
      .object({
        id: z.string().min(1).max(100),
        type: z.string().min(1).max(60),
        app_user_id: z.string().max(200).nullish(),
        original_app_user_id: z.string().max(200).nullish(),
        aliases: appUserIds,
        transferred_from: appUserIds,
        transferred_to: appUserIds,
      })
      .loose(),
  })
  .loose();
export type RevenueCatWebhookBody = z.infer<typeof revenueCatWebhookBodySchema>;

/** Our people an event names, by their store ids: every one among the event's own, its first, its aliases and
 *  a transfer's both sides (RevenueCat: "search both the original_app_user_id and the aliases
 *  array"), each once. */
export function storeIdsNamed(event: RevenueCatWebhookBody["event"]): string[] {
  const ids = [
    event.app_user_id,
    event.original_app_user_id,
    ...(event.aliases ?? []),
    ...(event.transferred_from ?? []),
    ...(event.transferred_to ?? []),
  ];
  const ours = ids.filter((id): id is string => typeof id === "string" && storeIdSchema.safeParse(id).success);
  return [...new Set(ours)];
}

const date = z.iso.datetime({ offset: true });

/** One entitlement in the answer: "including any expired entitlements". */
const entitlementSchema = z
  .object({
    expires_date: date.nullable(),
    grace_period_expires_date: date.nullish(),
    product_identifier: z.string().min(1).max(200),
    /** Google Play's base plan ("monthly"), apart from the product (`storePlanCode`). */
    product_plan_identifier: z.string().min(1).max(200).nullish(),
    purchase_date: date,
  })
  .loose();

/** One subscription in the answer, keyed by its product: Google Play's two base plans share one entry. */
const subscriptionSchema = z
  .object({
    product_plan_identifier: z.string().min(1).max(200).nullish(),
    expires_date: date.nullable(),
    grace_period_expires_date: date.nullish(),
    billing_issues_detected_at: date.nullish(),
    unsubscribe_detected_at: date.nullish(),
    refunded_at: date.nullish(),
    is_sandbox: z.boolean(),
    store: z.string().min(1).max(40),
  })
  .loose();

/** `GET /v1/subscribers/{app_user_id}`'s answer: the person's whole record at RevenueCat as it
 *  stands when it answers. */
export const revenueCatCustomerSchema = z
  .object({
    request_date_ms: z.number().int().positive(),
    subscriber: z
      .object({
        original_app_user_id: z.string().max(200),
        entitlements: z.record(z.string().max(200), entitlementSchema),
        subscriptions: z.record(z.string().max(200), subscriptionSchema),
        /** One-time purchases, keyed by product: read apart, by `revenueCatOneTimePurchasesSchema` (`scanPacks.ts`),
         *  so a shape it does not know never stops the plan above being read. */
        non_subscriptions: z.unknown().optional(),
      })
      .loose(),
  })
  .loose();
export type RevenueCatCustomer = z.infer<typeof revenueCatCustomerSchema>;

/** `DELETE /v1/subscribers/{app_user_id}`'s answer (revenuecat.com/docs/api-v1/customers, read 2026-12-13):
 *  "`deleted`: Whether or not the customer delete request was accepted". */
export const revenueCatDeleteAnswerSchema = z.object({ deleted: z.boolean() }).loose();
