// The admin page (ROADMAP Stage 2 item 14a-i). What a person gets is read through the plan check's
// own module (`entitlementsOfMany`), never worked out a second time here.
import type { Sql } from "postgres";
import {
  ADMIN_DAY_PEOPLE_PAGE,
  ADMIN_DAYS_PAGE,
  ADMIN_CHANGES_PAGE,
  authEmailSchema,
  blockReasonSchema,
  closeReasonSchema,
  type AdminChange,
  type AdminChangesResponse,
  type AdminDayResponse,
  type AdminDayUsed,
  type AdminPeopleQuery,
  type AdminPeopleResponse,
  type AdminPeopleSummary,
  type AdminPerson,
  type AdminPersonDaysResponse,
} from "@app/shared";
import { entitlementsOfMany } from "../entitlements/service.js";
import { ownSubscriptionOf } from "../subscription/service.js";
import { cursorOf, parseCursor } from "./cursor.js";
import { keptBlock } from "./blocksRepo.js";
import * as repo from "./repo.js";

export interface AdminDeps {
  sql: Sql;
}

export const PAGE_SIZE = 50;

/** The plan they bought, as their phone shows it, and whether it is a store's test purchase. */
function ownOf(row: repo.PersonRow["own"]): AdminPerson["own"] {
  const own = row === null ? null : ownSubscriptionOf(row);
  return own === null || row === null ? null : { ...own, test: row.sandbox };
}

/** The rows as the page shows them; `adminId` is whose page it is. */
async function peopleOf(deps: AdminDeps, page: repo.PersonRow[], adminId: string): Promise<AdminPerson[]> {
  const plans = await entitlementsOfMany(deps.sql, page.map((row) => row.id));
  return page.map((row): AdminPerson => {
    const entitlements = plans.get(row.id);
    if (entitlements === undefined) throw new Error("entitlementsOfMany answers for every person asked");
    return {
      id: row.id,
      name: row.display_name,
      email: row.email,
      signedUpAt: row.created_at.toISOString(),
      lastSeenAt: row.last_active_at === null ? null : row.last_active_at.toISOString(),
      own: ownOf(row.own),
      gyms: row.gyms,
      // The limit and how it is counted; a business's free trial (4a-i) is named, never which one.
      mealScans: { window: entitlements.meal_scan.window, limit: entitlements.meal_scan.limit },
      routePlans: { window: entitlements.route_gen.window, limit: entitlements.route_gen.limit },
      block: row.blocked_at === null ? null : { at: row.blocked_at.toISOString(), reason: row.block_reason ?? "terms", note: row.block_note ?? "", told: row.block_told === true },
      staff: row.staff,
      sameMailbox: row.same_mailbox,
      owns: row.owns,
      emailProved: row.email_proved,
      you: row.id === adminId,
    };
  });
}

export async function listPeople(deps: AdminDeps, adminId: string, query: AdminPeopleQuery): Promise<AdminPeopleResponse> {
  const email = query.search === undefined ? null : (authEmailSchema.safeParse(query.search).data ?? null);
  const [rows, kept] = await Promise.all([
    repo.listPeople(deps.sql, {
      search: query.search ?? null,
      mailbox: email,
      show: query.show ?? null,
      only: null,
      after: parseCursor(query.after),
      limit: PAGE_SIZE + 1,
    }),
    // A whole address searched for may be a blocked person's that no account uses (14e): no row says so.
    email === null || query.after !== undefined ? null : keptBlock(deps.sql, email),
  ]);
  const page = rows.slice(0, PAGE_SIZE);
  const last = page[page.length - 1];
  return {
    people: await peopleOf(deps, page, adminId),
    next: rows.length > PAGE_SIZE && last !== undefined ? cursorOf(last) : null,
    kept: kept === null || email === null ? null : { email, reason: kept.reason, until: kept.until.toISOString() },
  };
}

/** One person as their row shows them, or null when they are not a person using the app. */
export async function personRow(deps: AdminDeps, adminId: string, userId: string): Promise<AdminPerson | null> {
  const rows = await repo.listPeople(deps.sql, { search: null, mailbox: null, show: null, only: userId, after: null, limit: 1 });
  return (await peopleOf(deps, rows, adminId))[0] ?? null;
}

/** How many people have the app each way, and the month's AI cost (14c). */
export async function peopleSummary(deps: AdminDeps, zone: string): Promise<AdminPeopleSummary> {
  const [counts, cost] = await Promise.all([repo.countPeople(deps.sql), repo.aiCostThisMonth(deps.sql, zone)]);
  return { ...counts, aiCostMicro: micro(cost) };
}

/** A change as the page lists it. */
function changeOf(row: repo.ChangeRow): AdminChange {
  const base = { id: row.id, at: row.at.toISOString() };
  const kind = repo.CHANGE_KINDS[row.action];
  switch (kind) {
    case "limit":
      if (row.feature === null) throw new Error(`the admin's change ${row.id} was written without its feature`);
      return { ...base, kind, person: row.person, feature: row.feature, perDay: row.per_day };
    case "website_taken_down":
    case "website_put_back":
    case "report_done":
      return { ...base, kind, business: row.business };
    case "trial_day":
      if (row.day_from === null || row.day_to === null) throw new Error(`the admin's change ${row.id} was written without its days`);
      return { ...base, kind, business: row.business, from: row.day_from, to: row.day_to };
    case "trial_again":
      if (row.day_to === null) throw new Error(`the admin's change ${row.id} was written without its day`);
      return { ...base, kind, business: row.business, to: row.day_to };
    case "codes_made":
      return { ...base, kind, count: row.code_count ?? 1, days: row.code_days, note: row.code_note ?? "" };
    case "person_blocked":
      return { ...base, kind, person: row.person, reason: row.block_reason === null ? null : blockReasonSchema.parse(row.block_reason), note: row.block_note ?? "" };
    case "person_unblocked":
      return { ...base, kind, person: row.person };
    case "sign_in_unblocked":
      return { ...base, kind };
    case "business_closed":
      return { ...base, kind, business: row.business, reason: row.close_reason === null ? null : closeReasonSchema.parse(row.close_reason), note: row.close_note ?? "" };
    case "business_opened":
    case "look_cleared":
      return { ...base, kind, business: row.business };
    case "code_cancelled":
      return { ...base, kind, firstLetters: row.code_letters, note: row.code_note ?? "" };
  }
}

/** What you did: every change this admin made on the page, newest first, ADMIN_CHANGES_PAGE at a time (14c). */
export async function changes(deps: AdminDeps, actorUserId: string, before: string | undefined): Promise<AdminChangesResponse> {
  const rows = await repo.listChanges(deps.sql, { actorUserId, before: before ?? null, limit: ADMIN_CHANGES_PAGE + 1 });
  const page = rows.slice(0, ADMIN_CHANGES_PAGE);
  const last = page[page.length - 1];
  return { changes: page.map(changeOf), next: rows.length > ADMIN_CHANGES_PAGE && last !== undefined ? last.id : null };
}

/** A sum of micro-dollars read as text, as a whole number the page can show. */
function micro(text: string): number {
  const n = Number(text);
  if (!Number.isSafeInteger(n) || n < 0) throw new Error("a cost outside a safe whole number");
  return n;
}

/** What a row says was saved, in the page's words (14a-iii). */
function usedOf(row: repo.SavedCounts): AdminDayUsed {
  return {
    mealPhotosSaved: row.photo,
    packLabelsSaved: row.label,
    mealsByHand: row.hand,
    runsSaved: row.run,
    workoutsSaved: row.workout,
    bodyMeasurements: row.body,
  };
}

/** One person's days, ADMIN_DAYS_PAGE at a time (ROADMAP Stage 2 item 14a-ii); null when they are
 *  not a person using the app. */
export async function personDays(
  deps: AdminDeps,
  input: { userId: string; zone: string; dayZone: string | null; before: string | null; now: Date },
): Promise<AdminPersonDaysResponse | null> {
  const rows = await repo.personDays(deps.sql, { ...input, count: ADMIN_DAYS_PAGE });
  const first = rows[0];
  if (first === undefined) return null;
  const days = rows.flatMap((r) =>
    r.day === null ? [] : [{ day: r.day, minutes: r.minutes, mealScans: r.meal, routePlans: r.route, costMicro: micro(r.cost), used: usedOf(r) }],
  );
  const earliest = days[days.length - 1];
  return {
    person: { id: first.id, name: first.display_name, email: first.email },
    zone: first.zone,
    zoneFromPhone: first.from_phone,
    today: first.today,
    days,
    next: earliest !== undefined && earliest.day > first.first_shown ? earliest.day : null,
  };
}

/** Everyone who used the app on one day, with the day's totals (14a-ii). */
export async function dayPeople(deps: AdminDeps, input: { day: string; zone: string; from: number }): Promise<AdminDayResponse> {
  const list = await repo.dayList(deps.sql, { ...input, limit: ADMIN_DAY_PEOPLE_PAGE });
  const people = list.page.map((r) => ({
    id: r.id,
    name: r.display_name,
    email: r.email,
    minutes: r.minutes,
    mealScans: r.meal,
    routePlans: r.route,
    costMicro: micro(r.cost),
    used: usedOf(r),
  }));
  const shown = input.from + people.length;
  return {
    day: input.day,
    totals: {
      people: list.totals.people,
      minutes: list.totals.minutes,
      mealScans: list.totals.meal,
      routePlans: list.totals.route,
      costMicro: micro(list.totals.cost),
    },
    people,
    next: shown < list.totals.people ? shown : null,
  };
}
