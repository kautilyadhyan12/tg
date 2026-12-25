// P2.4 — quota middleware, generalizing quotas.py (v1 §6.1: "limits read
// from plan entitlements; Redis atomic counters; fail-open/closed per
// feature (keep your philosophy verbatim)"). Ported doctrine (quotas.py:7-11):
//   · cheap features fail OPEN when Redis is down — availability wins,
//     worst case a few dollars (the chat coach was the one; deleted
//     2026-10-15, so none does today);
//   · expensive features (meal_scan vision, route_gen ORS) fail CLOSED —
//     an unmetered hour of these is the actual bankruptcy scenario.
// Increment-before-run (quotas.py:43-46): one atomic Redis op counts the use
// before the work runs; a use refused over the limit is taken off again, and a
// route whose work then fails through no fault of the person's gives the use
// back with refundQuota (Part 8 §5.3).
// Keys per v1 §7.2: quota:{feature}:{user}:{yyyymmdd} (day) / :{yyyymm}
// (month); quotas stay UTC (Part 4 §3.1 note). A business's free trial (4a-i)
// counts once for the whole trial: quota:{feature}:{user}:trial:{its id}.
// Each use's row in metered_uses names the same window, and the larger of the two is the count (21e-v): a Redis that
// restarts empty never gives a month's scans again, each of which is money to us.
import type { FastifyReply, FastifyRequest } from "fastify";
import type { Sql } from "postgres";
import { paidEntitlementsSchema, type MeteredFeature, type PhotoScansLeft } from "@app/shared";
import type { MeteredFeatureName } from "./schemas.js";
import type { RedisLike } from "../../redis.js";
import { getEntitlements } from "../entitlements/service.js";
import { trialPlanFor } from "../orgs/repo.js";
import { takeExtraScan } from "../scanPacks/service.js";
import { gymNameOf, recordUse, trialShown, unrecordUse, usesIn } from "./repo.js";

// quotas.py:8-11 policy, verbatim.
const FAIL_OPEN: Record<MeteredFeatureName, boolean> = {
  meal_scan: false,
  route_gen: false,
};

// quotas.py:27 — +60s slack so the key outlives its window.
const DAY_TTL_S = 24 * 60 * 60 + 60;
const MONTH_TTL_S = 32 * 24 * 60 * 60 + 60; // key embeds the month; TTL just outlives it

const pad = (n: number) => String(n).padStart(2, "0");

/** A limit, or just its window where it counts by the day or the month. */
type Counted = MeteredFeature | "day" | "month";
const meterOf = (counted: Counted): MeteredFeature => (typeof counted === "string" ? { window: counted, limit: 0 } : counted);

/** The window a use is counted in: a day, a month, or one trial. */
export function countedIn(counted: Counted, now: Date): string {
  const meter = meterOf(counted);
  // A trial's own count, whatever the day: a second trial, at another business, starts afresh.
  if (meter.window === "trial") return `trial:${meter.trial.id}`;
  const y = now.getUTCFullYear();
  const m = pad(now.getUTCMonth() + 1);
  return meter.window === "day" ? `${String(y)}${m}${pad(now.getUTCDate())}` : `${String(y)}${m}`;
}

export const quotaKey = (feature: string, userId: string, counted: Counted, now: Date): string => `quota:${feature}:${userId}:${countedIn(counted, now)}`;

/** How long a count is kept: past its window, and a trial's a day past the trial's end (the sweep ends
 *  a trial up to a day late, and its members keep it until then). */
function keepSeconds(meter: MeteredFeature, now: Date): number {
  if (meter.window !== "trial") return meter.window === "day" ? DAY_TTL_S : MONTH_TTL_S;
  return Math.max(60, Math.ceil((Date.parse(meter.trial.endsAt) - now.getTime()) / 1000) + DAY_TTL_S);
}

/** Next UTC reset instant for the friendly 429 (v1 §9.3: "resets tomorrow"); a trial's scans are not
 *  counted afresh, and the trial's end is when it stops counting them. */
export function resetsAt(counted: Counted, now: Date): string {
  const meter = meterOf(counted);
  if (meter.window === "trial") return meter.trial.endsAt;
  const next =
    meter.window === "day"
      ? Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)
      : Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
  return new Date(next).toISOString();
}

export interface QuotaDeps {
  sql: Sql;
  redis: RedisLike;
  /** Injectable clock: quota-window unit tests never sleep. */
  now?: () => Date;
}

/** A use counted for a request: its Redis key, and its row in metered_uses (ROADMAP 14a-ii). */
export interface CountedUse {
  key: string;
  useId: string;
}

/** preHandler factory — MUST be listed after app.authenticate (R3.3 order:
 *  authn → … → entitlement → quota). Wired to the meal and route routes. `onCounted` hears the use a
 *  request counted, for refundUse. Each counted use is also written down with when (metered_uses), so
 *  the admin page reads it day by day; a use that cannot be written down is not counted either. */
export function requireQuota(
  feature: MeteredFeatureName,
  deps: QuotaDeps,
  onCounted?: (req: FastifyRequest, use: CountedUse) => void,
) {
  return async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const userId = req.authUser?.id;
    if (userId === undefined) throw new Error("requireQuota must run after app.authenticate");
    const now = (deps.now ?? (() => new Date()))();

    const { entitlements } = await getEntitlements(deps, userId);
    const meter = entitlements[feature];
    const { window, limit } = meter;

    const key = quotaKey(feature, userId, meter, now);
    const count = await deps.redis.incrWithTtl(key, keepSeconds(meter, now));

    if (count === null) {
      // Redis down — cannot meter (quotas.py:49-58).
      if (FAIL_OPEN[feature]) {
        req.log.warn({ event: "quota.skipped_redis_down", feature, userId }, "quota check skipped");
        return;
      }
      req.log.error({ event: "quota.refused_redis_down", feature, userId }, "quota refused");
      await reply.status(503).send({
        error: "quota_unavailable",
        message: "This feature is temporarily unavailable. Please try again in a few minutes.",
        requestId: req.id,
      });
      return;
    }

    const inWindow = countedIn(meter, now);
    // This one and every use before it: Redis's count, or the uses written down where Redis has lost some.
    let used: number;
    try {
      used = Math.max(count, (await usesIn(deps.sql, feature, userId, inWindow)) + 1);
    } catch (err) {
      await deps.redis.decrIfPositive(key);
      throw err;
    }
    if (used > limit) {
      // The day's own are used: an extra photo scan bought in the app pays for it, if one is left and fewer than
      // the most in a day were made (21i-i). Its row is kept with the use's, and a failed scan gives it back with it.
      if (feature === "meal_scan") {
        let extra: string | null;
        try {
          extra = await takeExtraScan(deps.sql, { userId, now, scannedBefore: window === "day" ? used - 1 : null, countedIn: inWindow });
        } catch (err) {
          await deps.redis.decrIfPositive(key);
          throw err;
        }
        if (extra !== null) {
          onCounted?.(req, { key, useId: extra });
          return;
        }
      }
      // A refused try leaves the count as it found it, so a use given back later
      // (refundQuota) can be used again.
      if ((await deps.redis.decrIfPositive(key)) !== true) {
        req.log.warn({ event: "quota.refusal_not_uncounted", feature, userId }, "a refused use stayed counted");
      }
      await reply.status(429).send({ ...(await quotaRefusal(deps.sql, feature, meter, now)), requestId: req.id });
      return;
    }
    let useId: string;
    try {
      useId = await recordUse(deps.sql, feature, userId, now, inWindow);
    } catch (err) {
      await deps.redis.decrIfPositive(key);
      throw err;
    }
    onCounted?.(req, { key, useId });
  };
}

/** The 429 for a use past its limit. A member of a business on its free trial (4a-i) is also told whose trial it
 *  is and how many it held, as the phone's line under the camera says it. */
export async function quotaRefusal(
  sql: Sql,
  feature: MeteredFeatureName,
  meter: MeteredFeature,
  now: Date,
): Promise<{ error: "quota_exceeded"; message: string; resetsAt: string; window?: "trial"; limit?: number; gymName?: string }> {
  const base = {
    error: "quota_exceeded" as const,
    message: `You've used all ${String(meter.limit)} ${feature} uses for this ${meter.window}.`,
    resetsAt: resetsAt(meter, now),
  };
  if (meter.window !== "trial") return base;
  const gymName = await gymNameOf(sql, meter.trial.gymId);
  return gymName === null ? base : { ...base, window: "trial", limit: meter.limit, gymName };
}

/** Gives back one use counted under `key` (the key requireQuota's onCounted
 *  heard): work that failed through no fault of the person's costs them nothing
 *  (Part 8 §5.3, "no quota consumed on failures"). The counter keeps its window
 *  and never goes below zero, and a window that has ended is not brought back.
 *  false = nothing given back (Redis down, or nothing left counted). */
export async function refundQuota(redis: RedisLike, key: string): Promise<boolean> {
  return (await redis.decrIfPositive(key)) === true;
}

/** A use's row that would not go is tried again this long after each failure. */
const UNRECORD_AGAIN_MS = [250, 750] as const;

/** Takes a counted use's row out of metered_uses, then gives the use back (refundQuota): the admin page counts what the
 *  person's limit counts, and the same use given back twice gives back one. The row goes first, whatever Redis answers:
 *  it is what an extra scan somebody paid for is counted by, and what a count Redis has lost is read from, so a scan
 *  that failed while Redis was down is not lost with it (21e-v). A database that does not answer is asked again twice,
 *  about a second in all; when it still does not, the row stays and goes on counting, so the use is NOT given back, which
 *  is said (false) and logged: never a failed scan's own answer turned into a fault. */
export async function refundUse(
  deps: { sql: Sql; redis: RedisLike; log: { warn: (obj: object, msg: string) => void } },
  userId: string,
  use: CountedUse,
): Promise<boolean> {
  let was: "own" | "extra" | null;
  for (let tried = 0; ; tried++) {
    try {
      was = await unrecordUse(deps.sql, userId, use.useId);
      break;
    } catch (err) {
      const waitMs = UNRECORD_AGAIN_MS[tried];
      if (waitMs === undefined) {
        deps.log.warn({ event: "quota.unrecord_failed", userId, err }, "a use to give back is still written down, and counted");
        // The delete may have been done and only its answer lost: Redis's count then has to come down as well.
        await refundQuota(deps.redis, use.key);
        return false;
      }
      await new Promise((next) => setTimeout(next, waitMs));
    }
  }
  if (was === null) return false;
  // False: Redis had lost the count, and the row was all there was of it. Null: Redis is down, and holds one too many
  // of the plan's own when it comes back.
  return (await deps.redis.decrIfPositive(use.key)) !== null || was === "extra";
}

/** How many uses a person has left of what their plan allows, read without counting one, as `requireQuota` counts them.
 *  Null where the count cannot be read: an empty read is no use yet, unless Redis itself does not answer. */
export async function quotaLeft(
  feature: MeteredFeatureName,
  deps: QuotaDeps,
  userId: string,
): Promise<{ meter: MeteredFeature; left: number | null }> {
  const now = (deps.now ?? (() => new Date()))();
  const { entitlements } = await getEntitlements(deps, userId);
  const meter = entitlements[feature];
  const held = await deps.redis.get(quotaKey(feature, userId, meter, now));
  if (held === null && !(await deps.redis.setex(`quota:reachable:${userId}`, 60, "1"))) return { meter, left: null };
  const used = Math.max(held === null ? 0 : Number(held), await usesIn(deps.sql, feature, userId, countedIn(meter, now)));
  return { meter, left: Number.isSafeInteger(used) ? Math.max(0, meter.limit - used) : null };
}

/** `GET /v1/nutrition/photo-scans`: how many photo scans are left, in the shape it had for a day or a month; for a
 *  member of a business on its free trial (4a-i), with the business's name and its price list's own number a day,
 *  which starts with its plan (null where the list counts by the month, or has no size to offer). Every size of one
 *  list gives the same number (`priceList.unit.test.ts`), so the list's trial size says it for all: 7 in dollars, 3
 *  in rupees (4b-i), even for a trial begun on a rupee row since retired, whose own row said 7. */
export async function photoScansLeft(deps: QuotaDeps, userId: string): Promise<PhotoScansLeft> {
  const { meter, left } = await quotaLeft("meal_scan", deps, userId);
  if (meter.window !== "trial") return { window: meter.window, limit: meter.limit, left };
  const shown = await trialShown(deps.sql, meter.trial.id);
  // The trial or its business gone since the 60-second memory was written: nothing true to say, so nothing is said.
  if (shown === null) return { window: "day", limit: meter.limit, left: null };
  const list = await trialPlanFor(deps.sql, shown.currency);
  const plan = paidEntitlementsSchema.safeParse(list?.memberEntitlements ?? {});
  const perDay = plan.success && plan.data.meal_scan.window === "day" ? plan.data.meal_scan.limit : null;
  return { window: "trial", limit: meter.limit, left, gymName: shown.gymName, afterADay: perDay !== null && perDay > 0 ? perDay : null };
}
