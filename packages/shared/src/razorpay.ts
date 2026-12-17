// What Razorpay's API and webhooks send (razorpay.com/docs, Subscriptions, read 2026-09-29;
// shapes checked against Kd's test account that day). An Indian gym pays through Razorpay
// (Kd, RULINGS 2026-09-24; ROADMAP Stage 3 item 1d). Only the fields the app reads are
// named; Razorpay adds fields freely, so its objects are not strict.
import { z } from "zod";

const razorpayId = (prefix: string) => z.string().regex(new RegExp(`^${prefix}_[A-Za-z0-9]{14}$`));

export const razorpayPlanIdSchema = razorpayId("plan");
export const razorpaySubscriptionIdSchema = razorpayId("sub");
export const razorpayPaymentIdSchema = razorpayId("pay");
export const razorpayCustomerIdSchema = razorpayId("cust");
export const razorpayInvoiceIdSchema = razorpayId("inv");

/** A public key id: `rzp_test_…` or `rzp_live_…`. The browser's checkout needs it. */
export const razorpayKeyIdSchema = z.string().regex(/^rzp_(test|live)_[A-Za-z0-9]{14}$/);

/** Razorpay sends `[]` for notes that are empty, and an object otherwise. */
const notesSchema = z
  .union([z.record(z.string(), z.unknown()), z.array(z.unknown()).max(0)])
  .transform((n): Record<string, unknown> => (Array.isArray(n) ? {} : n));

const unixSeconds = z.number().int().nonnegative();

export const razorpayPlanSchema = z.object({
  id: razorpayPlanIdSchema,
  entity: z.literal("plan"),
  period: z.string(),
  interval: z.number().int(),
  item: z.object({
    active: z.boolean(),
    amount: z.number().int().nonnegative(),
    currency: z.string().length(3),
    name: z.string(),
  }),
  notes: notesSchema,
});
export type RazorpayPlan = z.infer<typeof razorpayPlanSchema>;

export const razorpayPlanListSchema = z.object({
  entity: z.literal("collection"),
  count: z.number().int().nonnegative(),
  items: z.array(razorpayPlanSchema),
});

/** Razorpay's subscription states (docs, "Subscription States"). An unknown one does not
 *  parse, so it is never read as any of these. */
export const razorpaySubscriptionStatusSchema = z.enum([
  "created",
  "authenticated",
  "active",
  "pending",
  "halted",
  "cancelled",
  "completed",
  "expired",
  "paused",
]);
export type RazorpaySubscriptionStatus = z.infer<typeof razorpaySubscriptionStatusSchema>;

export const razorpaySubscriptionSchema = z.object({
  id: razorpaySubscriptionIdSchema,
  entity: z.literal("subscription"),
  plan_id: razorpayPlanIdSchema,
  customer_id: razorpayCustomerIdSchema.nullable().optional(),
  status: razorpaySubscriptionStatusSchema,
  current_start: unixSeconds.nullable(),
  current_end: unixSeconds.nullable(),
  ended_at: unixSeconds.nullable(),
  charge_at: unixSeconds.nullable(),
  start_at: unixSeconds.nullable(),
  quantity: z.number().int(),
  total_count: z.number().int(),
  paid_count: z.number().int().nonnegative(),
  notes: notesSchema,
  created_at: unixSeconds,
  /** When its window can no longer be paid (Unix seconds); null when it has no limit. */
  expire_by: unixSeconds.nullable().optional(),
  /** Sent back when a subscription is created (not when fetched): what it will charge. */
  plan: razorpayPlanSchema.optional(),
});
export type RazorpaySubscription = z.infer<typeof razorpaySubscriptionSchema>;

export const razorpayInvoiceSchema = z.object({
  id: razorpayInvoiceIdSchema,
  entity: z.literal("invoice"),
  status: z.string(),
  subscription_id: razorpaySubscriptionIdSchema.nullable().optional(),
  payment_id: razorpayPaymentIdSchema.nullable().optional(),
  /** Its whole amount: a bigger size's add-on is an invoice of its own (seen 2026-10-01). */
  amount: z.number().int().nonnegative().nullable().optional(),
  amount_paid: z.number().int().nonnegative().nullable().optional(),
  /** What is still owed on it: above 0 on an invoice Razorpay could not charge. */
  amount_due: z.number().int().nonnegative().nullable().optional(),
  /** When it was paid (Unix seconds); null while unpaid. */
  paid_at: z.number().int().nonnegative().nullable().optional(),
  /** When Razorpay made it (Unix seconds): the newest is the month now due. */
  created_at: unixSeconds.optional(),
  /** The end of the month it pays for (Unix seconds; seen on the test account, 2026-10-01). */
  billing_end: unixSeconds.nullable().optional(),
  /** Razorpay's own page for it: pays it while it is owed, and is its receipt once paid.
   *  Read through `razorpayPayLinkSchema` before anything is sent to a browser. */
  short_url: z.string().nullable().optional(),
});
export type RazorpayInvoice = z.infer<typeof razorpayInvoiceSchema>;

export const razorpayInvoiceListSchema = z.object({
  entity: z.literal("collection"),
  count: z.number().int().nonnegative(),
  items: z.array(razorpayInvoiceSchema),
});

export const razorpayPaymentSchema = z.object({
  id: razorpayPaymentIdSchema,
  entity: z.literal("payment"),
  amount: z.number().int().nonnegative(),
  currency: z.string().length(3),
  status: z.string(),
  amount_refunded: z.number().int().nonnegative(),
  /** "Whether the payment is done via an international card or a domestic one" (docs, "Payments Entity"); said on the
   *  payment and on its card. On the test account, 2026-12-17: true on a foreign test card, false on every Indian card and
   *  UPI payment. Never read from the card's `issuer`: that foreign test card names an Indian bank there. A value that is
   *  no yes or no is "not said", so a refund of the payment is never held up by it. */
  international: z.boolean().nullable().optional().catch(null),
  card: z
    .object({ international: z.boolean().nullable().optional() })
    .nullable()
    .optional()
    .catch(null),
});
export type RazorpayPayment = z.infer<typeof razorpayPaymentSchema>;

export const razorpayErrorSchema = z.object({
  error: z.object({ code: z.string(), description: z.string().optional() }),
});

/** A link to one of Razorpay's own pages: https, on rzp.io or razorpay.com, nowhere else. */
export const razorpayPayLinkSchema = z
  .url()
  .max(2000)
  .refine((value) => {
    let link: URL;
    try {
      link = new URL(value);
    } catch {
      return false;
    }
    const host = link.hostname;
    return (
      link.protocol === "https:" &&
      link.username === "" &&
      link.password === "" &&
      link.port === "" &&
      (host === "rzp.io" || host === "razorpay.com" || host.endsWith(".razorpay.com"))
    );
  }, "not a Razorpay link");

/** A webhook's body: only which event and which subscription it names are read. The worker
 *  asks Razorpay for the subscription itself before anything changes. */
export const razorpayWebhookBodySchema = z.object({
  entity: z.literal("event"),
  event: z.string().min(1).max(100),
  payload: z.object({
    subscription: z.object({ entity: z.object({ id: z.string() }) }).optional(),
    /** An invoice event (`invoice.paid`): a bill paid from its own page names its subscription here. */
    invoice: z.object({ entity: z.object({ subscription_id: z.string().nullable().optional() }) }).optional(),
  }),
});
