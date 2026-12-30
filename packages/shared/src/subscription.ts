// A person's own subscription as the phone shows it (ROADMAP Stage 5 21e-ii; Kd, 2026-12-13,
// rulings/2026-12-13-21e-ii.md): Settings' Subscription part, the KWAZO Pro page and the Delete account
// box read it. KWAZO Pro is for a person who pays for themselves; a member of a business has the app
// through the business and is never sent to it.
import { z } from "zod";
import { storeIdSchema } from "./storePlans.js";

/** The stores whose purchases give KWAZO Pro: Google Play and the App Store, the only way a person has it (Kd,
 *  2026-12-29, rulings/2026-12-29-14c.md). A plan given in RevenueCat's dashboard ("promotional"), RevenueCat's Test
 *  Store, which any copy of the app holding its key can buy from for nothing, and any store RevenueCat adds later,
 *  give nothing. */
export const COUNTED_STORES = ["play_store", "app_store"] as const;
export type CountedStore = (typeof COUNTED_STORES)[number];
export const countedStoreSchema = z.enum(COUNTED_STORES);

/** Where the person's own plan came from, so the phone can say where it is managed. `elsewhere`: a plan bought
 *  outside the app stores. */
export const ownPlanFromSchema = z.enum(["google_play", "app_store", "elsewhere"]);
export type OwnPlanFrom = z.infer<typeof ownPlanFromSchema>;

export const ownSubscriptionSchema = z
  .object({
    interval: z.enum(["month", "year"]),
    from: ownPlanFromSchema,
    /** `past_due`: the store could not take a payment and is trying again; the plan stays on meanwhile. */
    status: z.enum(["active", "past_due"]),
    /** True: it renews at `periodEnd`. False: it was cancelled, and ends then. */
    renews: z.boolean(),
    periodEnd: z.iso.datetime({ offset: true }).nullable(),
  })
  .strict();
export type OwnSubscription = z.infer<typeof ownSubscriptionSchema>;

/** `GET /v1/subscription`. */
export const subscriptionViewSchema = z
  .object({
    /** The person's own live plan; null when they have none. */
    own: ownSubscriptionSchema.nullable(),
    /** The businesses whose live plan gives this person the app, by name. `mayEnd`: the business is on its free trial, has
     *  cancelled, or has a payment not taken, so nobody is told to rely on it in place of their own plan. Sent only beside an own plan (41n), so a phone built
     *  before it, on which nobody could buy one yet, reads the answer as it did. */
    businesses: z.array(z.object({ id: z.uuid(), name: z.string().min(1).max(200), mayEnd: z.literal(true).optional() }).strict()).max(50),
  })
  .strict();
export type SubscriptionView = z.infer<typeof subscriptionViewSchema>;

/** `POST /v1/subscription/store-id`: the id the phone names this person by to RevenueCat, made the first time they
 *  open something the app sells and the same ever after (21e-v). Their own, shown to nobody else. */
export const storeIdAnswerSchema = z.object({ storeId: storeIdSchema }).strict();

/** `POST /v1/subscription/check`: the server asked the store's record now. `pending`: it could not be
 *  read just now, or the purchase is not in it yet; the phone says so and offers to check again. */
export const subscriptionCheckSchema = z
  .object({
    view: subscriptionViewSchema,
    read: z.enum(["read", "pending"]),
  })
  .strict();
export type SubscriptionCheck = z.infer<typeof subscriptionCheckSchema>;
