// Businesses and their plans on the admin page (ROADMAP Stage 2 item 14d; Kd, 2026-12-29): every business with its owner, its
// members and its plan, and a longer free trial for one of them. Nobody is emailed: Kd tells the business himself.
import type { FastifyBaseLogger } from "fastify";
import type { Sql } from "postgres";
import {
  ADMIN_OWNER_BUSINESSES_MOST,
  ADMIN_OWNER_FIRST,
  ADMIN_TRIAL_DAYS_MOST,
  type AdminBusiness,
  type AdminBusinessKind,
  type AdminBusinessesQuery,
  type AdminBusinessesResponse,
  type AdminBusinessesSummary,
  type AdminBusinessPlan,
  type AdminOwner,
  closeReasonSchema,
  type AdminTrialDayRequest,
} from "@app/shared";
import { AdminRefusal } from "./refusal.js";
import * as repo from "./businessesRepo.js";
import { countUnused } from "./trialCodesRepo.js";
import { cursorOf, parseCursor } from "./cursor.js";

export interface BusinessesDeps {
  sql: Sql;
  log: FastifyBaseLogger;
  now: () => Date;
}

/** Owners a page of the list holds, each with their first ADMIN_OWNER_FIRST businesses. */
export const OWNERS_PAGE = 25;

function paidState(row: repo.BusinessRow): "renews" | "ends" | "failed" | "starts" {
  if (row.status === "past_due") return "failed";
  if (row.cancel_at_period_end === true) return "ends";
  return row.status === "trialing" ? "starts" : "renews";
}

function planOf(row: repo.BusinessRow): AdminBusinessPlan {
  switch (row.stands) {
    case "trial":
      return { kind: "trial", lastDay: row.status === "trialing" ? row.trial_day : null };
    case "paying":
    case "test":
      return { kind: row.stands, state: paidState(row), on: row.period_day };
    case "ended":
      return { kind: "ended", on: row.ended_day, paid: row.owes ? "owes" : row.paid ? "before" : "never" };
    case "none":
      return { kind: "none" };
  }
}

export function businessOf(row: repo.BusinessRow): AdminBusiness {
  const plan = planOf(row);
  return {
    id: row.id,
    name: row.name,
    city: row.city,
    ownerName: row.owner_name,
    ownerEmail: row.owner_email,
    signedUpAt: row.created_at.toISOString(),
    members: row.members,
    plan,
    owners: row.owners,
    ownersEmailed: row.owners_emailed,
    closure:
      row.closed_at === null
        ? null
        : {
            at: row.closed_at.toISOString(),
            reason: row.close_reason === null ? null : closeReasonSchema.parse(row.close_reason),
            note: row.close_note ?? "",
            told: row.close_told,
            canOpen: row.owner_id !== null,
            planCarriesOn: row.carries_on,
          },
    // Nothing is given to a closed business: Kd opens it again first.
    give: row.closed ? null : plan.kind === "trial" && plan.lastDay !== null ? "days" : plan.kind === "ended" && plan.paid === "never" ? "again" : null,
    today: row.today,
  };
}

/** Businesses by their owner (Kd, 2026-12-30), a page of owners at a time; or, by `owner`, all of one owner's. */
export async function listBusinesses(deps: BusinessesDeps, query: AdminBusinessesQuery): Promise<AdminBusinessesResponse> {
  const alone = query.owner ?? null;
  const rows = await repo.listOwned(deps.sql, {
    search: alone === null ? (query.search ?? null) : null,
    kind: alone === null ? (query.plan ?? null) : null,
    owner: alone,
    after: alone === null ? parseCursor(query.after) : null,
    owners: OWNERS_PAGE + 1,
    each: alone === null ? ADMIN_OWNER_FIRST : ADMIN_OWNER_BUSINESSES_MOST,
    now: deps.now(),
  });
  const byOwner = new Map<string, repo.OwnedRow[]>();
  for (const row of rows) byOwner.set(row.owner_user_id, [...(byOwner.get(row.owner_user_id) ?? []), row]);
  const groups = [...byOwner.values()];
  const page = groups.slice(0, OWNERS_PAGE);
  const last = page[page.length - 1]?.[0];
  return { owners: page.flatMap(ownerOf), next: groups.length > OWNERS_PAGE && last !== undefined ? cursorOf({ created_us: last.top_us, id: last.top_id }) : null };
}

function ownerOf(rows: readonly repo.OwnedRow[]): AdminOwner[] {
  const first = rows[0];
  if (first === undefined) return [];
  return [
    {
      id: first.owner_user_id,
      name: first.owner_name,
      email: first.owner_email,
      joinedAt: first.owner_joined?.toISOString() ?? null,
      blocked: first.owner_blocked,
      total: first.owner_total,
      businesses: rows.map(businessOf),
    },
  ];
}

/** One business as the list shows it; null where there is none. */
export async function businessRow(deps: Pick<BusinessesDeps, "sql" | "now">, gymId: string): Promise<AdminBusiness | null> {
  const row = (await repo.businessesById(deps.sql, [gymId], deps.now()))[0];
  return row === undefined ? null : businessOf(row);
}

export async function businessesSummary(deps: Pick<BusinessesDeps, "sql" | "now">): Promise<AdminBusinessesSummary> {
  const [counts, codesUnused] = await Promise.all([repo.countBusinesses(deps.sql), countUnused(deps.sql, deps.now())]);
  const of = (kind: AdminBusinessKind): number => counts.get(kind) ?? 0;
  const kinds = { trial: of("trial"), paying: of("paying"), test: of("test"), ended: of("ended"), none: of("none"), closed: of("closed") };
  return { everyone: Object.values(kinds).reduce((a, b) => a + b, 0), ...kinds, codesUnused };
}

/** A free trial's new last day, and the business as it now stands. */
export async function setTrialDay(deps: BusinessesDeps, adminId: string, gymId: string, body: AdminTrialDayRequest): Promise<AdminBusiness> {
  const now = deps.now();
  const done = await repo.setTrialDay(deps.sql, { gymId, adminId, lastDay: body.lastDay, seen: body.seen, daysMost: ADMIN_TRIAL_DAYS_MOST, now });
  switch (done.kind) {
    case "done":
      break;
    case "not_found":
      throw new AdminRefusal(404, "not_found", "Business not found");
    case "day_not_allowed":
      throw new AdminRefusal(409, "day_not_allowed", `Pick a day from today to ${String(ADMIN_TRIAL_DAYS_MOST)} days ahead. Nothing was changed.`);
    case "closed":
      throw new AdminRefusal(409, "business_closed", "This business is closed. Nothing was changed.");
    case "paying":
      throw new AdminRefusal(409, "business_paying", "This business isn't on a free trial any more: it has a plan. Nothing was changed.");
    case "paid_before":
      throw new AdminRefusal(409, "business_paid_before", "This business has paid for a plan, so it can't have a free trial again. Nothing was changed.");
    case "never_started":
      throw new AdminRefusal(409, "trial_never_started", "This business hasn't started its free trial yet. Nothing was changed.");
    case "changed":
      throw new AdminRefusal(409, "trial_changed", "This business's free trial has changed since you opened this page. Nothing was changed: check it and try again.");
    case "no_plan":
      throw new AdminRefusal(409, "no_plan_for_currency", "There are no plans in this business's currency, so its free trial can't start. Nothing was changed.");
  }
  const business = await businessRow(deps, gymId);
  if (business === null) throw new Error("the business just changed is not in the list");
  deps.log.info({ event: "admin.trial_day_set", gymId, lastDay: body.lastDay }, "a business's free trial was given a new last day");
  return business;
}
