// How far back a person's plan reads their past (Part 4 §0.2's read-gate; P2.4 GAP-4/GAP-6): the free plan's last
// `history_days` days, 7 since ROADMAP Stage 5 21e-iv-a (Kd, rulings/2026-12-05-21e-plan.md), and every day on a paid plan
// (-1). It is a read-gate and never a deletion: what lies before it is kept, read by Download my data, and read again the
// day the person pays. Workouts, runs, the food diary and body measurements are read through it, one rule.
//
// Its own file, so that the runs' and the food diary's services read it without importing the workouts' service, which
// imports theirs.
import { shownHistoryDays } from "@app/shared";
import type { Sql } from "postgres";
import { safeTimeZone } from "../gamification/streak.js";
import { namedTimeZone } from "../training/service.js";
import { getUserSyncContext } from "../users/service.js";
import type { RedisLike } from "../../redis.js";
import { getEntitlements } from "./service.js";

export interface HistoryGateDeps {
  sql: Sql;
  redis: RedisLike;
}

/** What a plan lets a person read of their past: from `floor` on (null: everything), `limitedToDays` whole days
 *  (null: no limit), counted in `timeZone`, the person's own. */
export interface HistoryGate {
  floor: Date | null;
  limitedToDays: number | null;
  timeZone: string;
}

/** The person's own zone by its name, or UTC. An offset such as "+05:30" is UTC too: Postgres reads one with the
 *  opposite sign, so a day would land west of where it is (`namedTimeZone`). */
export async function userTz(sql: Sql, userId: string): Promise<string> {
  const ctx = await getUserSyncContext(sql, userId);
  return namedTimeZone(safeTimeZone(ctx.timezone)) ?? "UTC";
}

/** The start of the first of the last `days` whole days of `timeZone`, today included. */
export async function daysSince(sql: Sql, days: number, timeZone: string): Promise<Date> {
  const [row] = await sql<{ since: Date }[]>`
    SELECT ((date_trunc('day', now() AT TIME ZONE ${timeZone}) - make_interval(days => ${days - 1})) AT TIME ZONE ${timeZone}) AS since`;
  if (row === undefined) throw new Error("daysSince: no row");
  return row.since;
}

/** The plan's read-gate for this person. Reads the keystone resolver (v1 §8), never its own idea of the plan. The days
 *  are whole days in the person's own zone, today and the days before it (35c-i): a box saying "7 days" never counts the
 *  evening of an 8th, as a floor of 7×24 hours back from now would. */
export async function historyGate(deps: HistoryGateDeps, userId: string): Promise<HistoryGate> {
  const [{ entitlements }, timeZone] = await Promise.all([getEntitlements(deps, userId), userTz(deps.sql, userId)]);
  // -1 every day; 0 or less is today alone, never a floor after today that would show nothing (its review, L4).
  const days = shownHistoryDays(entitlements.history_days);
  if (days === null) return { floor: null, limitedToDays: null, timeZone };
  return { floor: await daysSince(deps.sql, days, timeZone), limitedToDays: days, timeZone };
}

/** The later of a requested start and the plan's floor: a query can narrow what is read, never widen it past the plan. */
export const laterOf = (since: Date | null, floor: Date | null): Date | null =>
  floor === null ? since : since === null || floor > since ? floor : since;
