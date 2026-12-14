// P2.4 — the keystone (v1 §6.1): effectivePlan(userId). "Nothing else in the
// codebase is allowed to reason about billing" (v1 §8) — every gate, quota,
// library filter, and history window calls THIS. Cached in Redis 60s, busted
// on billing/membership events (§4.1); the cache adapter fails soft, so a
// Redis outage degrades to per-request DB resolution, never an error.
import { randomUUID } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { Sql, TransactionSql } from "postgres";
import { z } from "zod";
import { PRO_ONLY, entitlementsSchema, paidEntitlementsSchema, type Entitlements, type EntitlementsMe, type OwnPlanExtra, type YourPlan } from "@app/shared";
import type { RedisLike } from "../../redis.js";
import * as repo from "./repo.js";

export interface EntitlementsDeps {
  sql: Sql;
  redis: RedisLike;
}

const CACHE_TTL_S = 60; // §4.1: "cache Redis 60 s"
// Each clearing gives the person a new mark, and the memory is kept under the mark it was read
// with: a check that read the database just before a change, and writes its answer after the
// clearing, writes it where no later check looks.
const MARK_TTL_S = 24 * 60 * 60;
const markKey = (userId: string) => `ent-mark:${userId}`;
// v2 since 21e-iii: a memory written before `pro_features` would be read with the key's default, free, for up to 60
// seconds after the update (its review, H2): it is never read.
const cacheKey = (userId: string, mark: string | null) => (mark === null ? `ent:v2:${userId}` : `ent:v2:${userId}:${mark}`);

type Source = EntitlementsMe["source"];

/** Feature blocks a higher-rank candidate replaces WHOLESALE; per-key
 *  max/OR only between EQUAL-rank candidates (DECISIONS P2.4 GAP-1 — raw
 *  numeric max across day-vs-month windows is meaningless). */
function mergeEqualRank(a: Entitlements, b: Entitlements): Entitlements {
  const metered = (
    x: Entitlements["meal_scan"],
    y: Entitlements["meal_scan"],
  ): Entitlements["meal_scan"] => {
    if (x.window === y.window) return { window: x.window, limit: Math.max(x.limit, y.limit) };
    return x.window === "day" ? x : y; // day-window plans are the generous tier
  };
  return {
    exercises: a.exercises.mode === "all" || b.exercises.mode === "all" ? { mode: "all" } : a.exercises,
    meal_scan: metered(a.meal_scan, b.meal_scan),
    route_gen: metered(a.route_gen, b.route_gen),
    history_days:
      a.history_days === -1 || b.history_days === -1
        ? -1
        : Math.max(a.history_days, b.history_days),
    programs: a.programs === "all" || b.programs === "all" ? "all" : "starter",
    global_leaderboards: a.global_leaderboards || b.global_leaderboards,
    share_watermark: a.share_watermark && b.share_watermark, // no-watermark wins
    pro_features: a.pro_features || b.pro_features,
  };
}

/** Pure §4.1 merge: free base, overlay the highest-rank candidates. Exported
 *  for the unit suite. */
export function mergeEntitlements(
  freeDoc: unknown,
  candidates: repo.CandidateRow[],
): { entitlements: Entitlements; source: Source } {
  const free = entitlementsSchema.parse(freeDoc ?? {});
  if (candidates.length === 0) return { entitlements: free, source: "free" };
  const topRank = Math.max(...candidates.map((c) => c.rank));
  const top = candidates.filter((c) => c.rank === topRank);
  let merged: Entitlements | null = null;
  let source: Source = "free";
  for (const c of top) {
    const doc = c.entitlements ?? c.memberEntitlements;
    // Defaults fill gaps with free values (R6.5), but for what only KWAZO Pro has: a plan that is paid for gives it
    // unless its document says otherwise. A plan with no document at all for this person gives nothing.
    const parsed = doc === null || doc === undefined ? entitlementsSchema.parse({}) : paidEntitlementsSchema.parse(doc);
    merged = merged === null ? parsed : mergeEqualRank(merged, parsed);
    // Own subscription wins the label on ties (display hint only, R3.1).
    if (c.entitlements !== null) source = "own_subscription";
    else if (source !== "own_subscription") source = "gym_membership";
  }
  return { entitlements: merged ?? free, source };
}

/** Kd's own number a day for a person (the admin page, ROADMAP Stage 2 item 14a-i) replaces what
 *  their plans give of that feature, higher or lower: what he sets is what they get, until he takes
 *  it back (Kd, 2026-11-08). Every other feature stays as the plans merged it. Pure; exported for
 *  its table test. */
export function applyOwnLimits(entitlements: Entitlements, own: repo.OwnLimits): Entitlements {
  return {
    ...entitlements,
    meal_scan: own.mealScan === null ? entitlements.meal_scan : { window: "day", limit: own.mealScan },
    route_gen: own.routeGen === null ? entitlements.route_gen : { window: "day", limit: own.routeGen },
  };
}

const cachedSchema = z.object({
  entitlements: entitlementsSchema,
  source: z.enum(["free", "own_subscription", "gym_membership"]),
});

export async function getEntitlements(
  deps: EntitlementsDeps,
  userId: string,
): Promise<EntitlementsMe> {
  const key = cacheKey(userId, await deps.redis.get(markKey(userId)));
  const hit = await deps.redis.get(key);
  if (hit !== null) {
    // Cache is external input (R2.3): a corrupt/old-format/manually-poked
    // value must NOT throw out of the resolver (T3 P2.4 — that would 500
    // /me, the history gate, and every metered route). Any parse or
    // schema failure is treated as a miss → DB re-resolve + re-cache below.
    let raw: unknown = null;
    try {
      raw = JSON.parse(hit);
    } catch {
      raw = null;
    }
    const parsed = cachedSchema.safeParse(raw);
    if (parsed.success) return parsed.data;
  }
  const [freeDoc, candidates, own] = await Promise.all([
    repo.getFreePlanDoc(deps.sql),
    repo.getCandidates(deps.sql, userId),
    repo.getOwnLimits(deps.sql, userId),
  ]);
  const merged = mergeEntitlements(freeDoc, candidates);
  const resolved = { entitlements: applyOwnLimits(merged.entitlements, own), source: merged.source };
  await deps.redis.setex(key, CACHE_TTL_S, JSON.stringify(resolved));
  return resolved;
}

const meterBeats = (own: Entitlements["meal_scan"], gym: Entitlements["meal_scan"]): boolean =>
  own.window === gym.window ? own.limit > gym.limit : own.window === "day" && own.limit > 0;

/** What a person's own plan gives beyond a gym's member plan — each feature where the
 *  own one is better, in the terms `mergeEqualRank` uses to call one better. Pure;
 *  exported for its table test. */
export function ownPlanExtras(own: Entitlements, gym: Entitlements): OwnPlanExtra[] {
  const extras: OwnPlanExtra[] = [];
  if (meterBeats(own.meal_scan, gym.meal_scan)) extras.push({ feature: "meal_scan", own: own.meal_scan, gym: gym.meal_scan });
  if (meterBeats(own.route_gen, gym.route_gen)) extras.push({ feature: "route_gen", own: own.route_gen, gym: gym.route_gen });
  if (gym.history_days !== -1 && (own.history_days === -1 || own.history_days > gym.history_days)) {
    extras.push({ feature: "history", ownDays: own.history_days === -1 ? null : own.history_days, gymDays: gym.history_days });
  }
  if (own.exercises.mode === "all" && gym.exercises.mode !== "all") extras.push({ feature: "all_exercises" });
  if (own.programs === "all" && gym.programs !== "all") extras.push({ feature: "all_programs" });
  if (own.global_leaderboards && !gym.global_leaderboards) extras.push({ feature: "global_leaderboards" });
  if (!own.share_watermark && gym.share_watermark) extras.push({ feature: "no_watermark" });
  return extras;
}

/** For each gym, what the person's own plan still adds once they join it; null for a
 *  person with no plan of their own, and no entry for a gym with no live plan. */
export async function yourPlansAt(sql: Sql, userId: string, gymIds: readonly string[]): Promise<Map<string, YourPlan>> {
  const own = await repo.getOwnPlans(sql, userId);
  if (own.length === 0 || gymIds.length === 0) return new Map();
  const [freeDoc, gyms] = await Promise.all([repo.getFreePlanDoc(sql), repo.getGymMemberDocs(sql, gymIds)]);
  const ownCandidates = own.map((row) => ({ rank: row.rank, entitlements: row.entitlements ?? {}, memberEntitlements: null }));
  const cancelAt = own.every((row) => row.provider === "revenuecat") ? "app_store" : "where_bought";
  const plans = new Map<string, YourPlan>();
  for (const [gymId, gym] of gyms) {
    const gymCandidate = { rank: gym.rank, entitlements: null, memberEntitlements: gym.memberEntitlements };
    // What the person gets with both, as the app itself merges them (a higher rank
    // replaces a lower one whole), against the gym's alone.
    const both = mergeEntitlements(freeDoc, [...ownCandidates, gymCandidate]).entitlements;
    const gymAlone = mergeEntitlements(freeDoc, [gymCandidate]).entitlements;
    plans.set(gymId, { extras: ownPlanExtras(both, gymAlone), cancelAt });
  }
  return plans;
}

/** Whether the person has what only KWAZO Pro has (`pro_features`), resolved as `getEntitlements`
 *  merges plans, read straight from the database: a reader inside a transaction, or with no Redis,
 *  gets the same answer the 60-second memory holds once a change clears it. */
export async function proFeaturesOf(sql: Sql | TransactionSql, userId: string): Promise<boolean> {
  const [freeDoc, candidates] = await Promise.all([repo.getFreePlanDoc(sql), repo.getCandidates(sql, userId)]);
  return mergeEntitlements(freeDoc, candidates).entitlements.pro_features;
}

/** The entitlement step of a route (after sign-in, before its limits): a person without KWAZO Pro's
 *  features is refused with `PRO_ONLY`, and the handler never runs. */
export function proOnly(deps: EntitlementsDeps): (req: FastifyRequest, reply: FastifyReply) => Promise<void> {
  return async (req, reply) => {
    const userId = req.authUser?.id;
    if (userId === undefined) throw new Error("authenticate preHandler did not run");
    if ((await getEntitlements(deps, userId)).entitlements.pro_features) return;
    await reply.status(403).send({ ...PRO_ONLY, requestId: req.id });
  };
}

/** §4.1/§10 bust seam — call on ANY billing or membership change. Today's
 *  callers: account deletion (memberships close); P3/gyms add the rest. */
export async function bustEntitlements(redis: RedisLike, userId: string): Promise<void> {
  await Promise.all([redis.setex(markKey(userId), MARK_TTL_S, randomUUID()), redis.del(cacheKey(userId, null))]);
}

/** What each of these people gets, as `getEntitlements` resolves it, read in three statements
 *  however many there are: the admin page's list. It neither reads nor fills the 60-second memory. */
export async function entitlementsOfMany(sql: Sql, userIds: readonly string[]): Promise<Map<string, Entitlements>> {
  if (userIds.length === 0) return new Map();
  const [freeDoc, candidates, own] = await Promise.all([
    repo.getFreePlanDoc(sql),
    repo.getCandidatesMany(sql, userIds),
    repo.getOwnLimitsMany(sql, userIds),
  ]);
  return new Map(
    userIds.map((id) => [
      id,
      applyOwnLimits(mergeEntitlements(freeDoc, candidates.get(id) ?? []).entitlements, own.get(id) ?? { mealScan: null, routeGen: null }),
    ]),
  );
}
