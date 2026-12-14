// P2.4 — the canonical entitlements JSON (Part 4 §3.3): "the only shape the
// quota middleware and repos read; every key has a default so old plan rows
// survive new features". Defaults are the FREE values from the §3.3 seed
// notes (meal 3/month, routes 2/month, history 7 since 21e-iv-a, starter program,
// watermark on, T1 exercises, no global boards). The chat coach's limit went
// with the coach (ROADMAP 9b); a stored plan still holding it parses clean.
import { z } from "zod";

export const meteredWindowSchema = z.enum(["day", "month"]);
export type MeteredWindow = z.infer<typeof meteredWindowSchema>;

const meteredFeatureSchema = z
  .object({ window: meteredWindowSchema, limit: z.number().int().nonnegative() })
  .strict();
export type MeteredFeature = z.infer<typeof meteredFeatureSchema>;

const exercisesEntitlementSchema = z.union([
  z.object({ mode: z.literal("all") }).strict(),
  z.object({ mode: z.literal("tier"), tier: z.string().min(1) }).strict(),
]);
export type ExercisesEntitlement = z.infer<typeof exercisesEntitlementSchema>;

/** Parsed with .default() per key — a plan row missing keys yields free-tier
 *  behavior for those keys, never a crash (R6.5). */
export const entitlementsSchema = z.object({
  exercises: exercisesEntitlementSchema.default({ mode: "tier", tier: "T1" }),
  meal_scan: meteredFeatureSchema.default({ window: "month", limit: 3 }),
  route_gen: meteredFeatureSchema.default({ window: "month", limit: 2 }),
  /** How many of the person's last days their past is read back (workouts, runs, the food diary, body measurements):
   *  -1 is every day. The free plan's 7 (ROADMAP Stage 5 21e-iv-a; Kd, rulings/2026-12-05-21e-plan.md: "Last 90 days
   *  should be 7 days") is a read-gate, never a deletion. */
  history_days: z.number().int().default(7),
  programs: z.enum(["starter", "all"]).default("starter"),
  global_leaderboards: z.boolean().default(false),
  share_watermark: z.boolean().default(true),
  /** What only KWAZO Pro has, and a paying business gives its members (ROADMAP Stage 5 21e-iii; Kd,
   *  rulings/2026-12-05-21e-plan.md): the meal plan and What to eat's ideas, the person's own daily
   *  numbers and the Nutrients page, the run plan, the pace chart and Progress's predictions. Free
   *  people have none of them; what they made while paying is kept and comes back when they pay. */
  pro_features: z.boolean().default(false),
});
export type Entitlements = z.infer<typeof entitlementsSchema>;

/** A plan a person or their business pays for, read as the merge reads it: what only KWAZO Pro has is given unless its
 *  document says otherwise, so a plan row written before the key (a retired plan, or any row before the seed that
 *  writes it runs) never locks out anybody who pays (21e-iii's review, H2). Only the free plan's document is read with
 *  `entitlementsSchema`, where it is not given. */
export const paidEntitlementsSchema = entitlementsSchema.extend({
  pro_features: z.boolean().default(true),
  /** Every day, for the same reason (21e-iv-a): a paid plan's row without the key never reads back only the free 7. */
  history_days: z.number().int().default(-1),
});

/** What the phone reads of GET /v1/entitlements/me (21e-iii): `pro_features` missing (a server from before it) is not
 *  known, never "free", so nobody who pays is shown KWAZO Pro's looks by an older server. */
export const proFeaturesMeSchema = z.object({
  entitlements: z.object({
    pro_features: z.boolean().optional(),
    /** How many days back the person's past is shown (21e-iv-a); -1 every day. Missing: not known, and no line says so. */
    history_days: z.number().int().optional(),
  }),
  /** When the plan's days begin (21e-iv-a review, L2): the start of the first of them in the person's own zone, as the
   *  server reads it; null for every day. Missing from a server before it: the phone counts the days on its own clock. */
  history_from: z.iso.datetime({ offset: true }).nullable().optional(),
});

/** How many days a plan's `history_days` shows (21e-iv-a review, L4): null for every day (-1), never fewer than one, today.
 *  The server's read and the phone's words go by this one rule. */
export const shownHistoryDays = (days: number): number | null => (days === -1 ? null : Math.max(1, days));

/** The server's refusal of something only KWAZO Pro has, to a person without it (403). The phone
 *  shows the lock in its place. */
export const PRO_ONLY = { error: "pro_only", message: "This comes with KWAZO Pro." } as const;

export const METERED_FEATURES = ["meal_scan", "route_gen"] as const;
export type MeteredFeatureName = (typeof METERED_FEATURES)[number];

/** GET /v1/entitlements/me (DECISIONS P2.4 GAP-3). */
export const entitlementsMeSchema = z.object({
  entitlements: entitlementsSchema,
  /** Highest-rank source that granted them (display hint, R3.1). */
  source: z.enum(["free", "own_subscription", "gym_membership"]),
});
export type EntitlementsMe = z.infer<typeof entitlementsMeSchema>;
