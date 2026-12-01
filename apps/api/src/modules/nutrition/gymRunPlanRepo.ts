// The run plans a gym gives its members (ROADMAP Stage 2 24c): the only file that reads or writes
// `gym_run_plans`. Every statement is keyed on the gym as well as the plan, so one gym's id never
// reaches another gym's plan. Who gets a plan is `gymMealPlanAudienceRepo.ts`, for both kinds.
import type { Sql } from "postgres";
import { GYM_RUN_UNITS, gymRunWeeksSchema, type GymRunUnits, type GymRunWeeks } from "@app/shared";
import { z } from "zod";

/** How many change ids are kept to know a change sent twice. */
const KEPT_CHANGES = 200;
const unitsSchema = z.enum(GYM_RUN_UNITS);

export interface StoredRunPlan {
  id: string;
  name: string;
  units: GymRunUnits;
  weeks: GymRunWeeks;
  /** Counts up each time a week is added or taken out. */
  layout: number;
  recentChanges: readonly string[];
  writtenBy: string | null;
  changedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface PlanRow {
  id: string;
  name: string;
  units: string;
  weeks: unknown;
  layout: number;
  recent_changes: string[] | null;
  written_by: string | null;
  changed_by: string | null;
  created_at: Date;
  updated_at: Date;
}

const asPlan = (r: PlanRow): StoredRunPlan => ({
  id: r.id,
  name: r.name,
  units: unitsSchema.parse(r.units),
  weeks: gymRunWeeksSchema.parse(r.weeks),
  layout: r.layout,
  recentChanges: r.recent_changes ?? [],
  writtenBy: r.written_by,
  changedBy: r.changed_by,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

/** A name is shown only for an account still in use, as a meal plan's writer is. */
const PLAN_COLUMNS = (sql: Sql) => sql`
  p.id, p.name, p.units, p.weeks, p.layout, p.recent_changes, p.created_at, p.updated_at,
  CASE WHEN w.status = 'active' THEN nullif(btrim(w.display_name), '') END AS written_by,
  CASE WHEN c.status = 'active' THEN nullif(btrim(c.display_name), '') END AS changed_by`;

export async function listPlans(sql: Sql, gymId: string): Promise<StoredRunPlan[]> {
  const rows = await sql<PlanRow[]>`
    SELECT ${PLAN_COLUMNS(sql)}
    FROM gym_run_plans p
    LEFT JOIN users w ON w.id = p.written_by_user_id
    LEFT JOIN users c ON c.id = p.changed_by_user_id
    WHERE p.gym_id = ${gymId}
    ORDER BY lower(p.name), p.id`;
  return rows.map(asPlan);
}

export async function getPlan(sql: Sql, gymId: string, planId: string): Promise<StoredRunPlan | null> {
  const rows = await sql<PlanRow[]>`
    SELECT ${PLAN_COLUMNS(sql)}
    FROM gym_run_plans p
    LEFT JOIN users w ON w.id = p.written_by_user_id
    LEFT JOIN users c ON c.id = p.changed_by_user_id
    WHERE p.gym_id = ${gymId} AND p.id = ${planId}`;
  const row = rows[0];
  return row === undefined ? null : asPlan(row);
}

/** The gym's country, where a new plan's units start from. */
export async function gymCountry(sql: Sql, gymId: string): Promise<string | null> {
  const rows = await sql<{ country: string | null }[]>`SELECT country FROM gyms WHERE id = ${gymId}`;
  return rows[0]?.country ?? null;
}

export type CreateOutcome = "made" | "already" | "elsewhere" | "name_taken" | "too_many";

const isUniqueViolation = (err: unknown): boolean => typeof err === "object" && err !== null && "code" in err && err.code === "23505";

/** A new plan under the browser's own id. The same id sent again is the plan already made; an id another
 *  gym holds is refused, as is a name the gym already uses and a gym at its most. */
export async function createPlan(
  sql: Sql, gymId: string, staffId: string, plan: { id: string; name: string; units: GymRunUnits; weeks: GymRunWeeks }, most: number,
): Promise<CreateOutcome> {
  try {
    return await sql.begin(async (tx) => {
      // One gym's new run plans one at a time: two at once cannot both pass the count. NO KEY UPDATE, so
      // the gym's other writes never wait on it.
      await tx`SELECT id FROM gyms WHERE id = ${gymId} FOR NO KEY UPDATE`;
      const held = await tx<{ gym_id: string }[]>`SELECT gym_id FROM gym_run_plans WHERE id = ${plan.id}`;
      const owner = held[0];
      if (owner !== undefined) return owner.gym_id === gymId ? "already" : "elsewhere";
      const counted = await tx<{ n: number; taken: boolean }[]>`
        SELECT count(*)::int AS n, coalesce(bool_or(lower(name) = lower(${plan.name})), false) AS taken
        FROM gym_run_plans WHERE gym_id = ${gymId}`;
      const count = counted[0];
      if (count?.taken === true) return "name_taken";
      if ((count?.n ?? 0) >= most) return "too_many";
      await tx`
        INSERT INTO gym_run_plans (id, gym_id, name, units, weeks, written_by_user_id, changed_by_user_id)
        VALUES (${plan.id}, ${gymId}, ${plan.name}, ${plan.units}, ${tx.json(plan.weeks)}, ${staffId}, ${staffId})`;
      return "made";
    });
  } catch (err) {
    // A rename to this name, or another gym's plan under this id, landing at the same instant.
    if (!isUniqueViolation(err)) throw err;
    return typeof err === "object" && err !== null && "constraint_name" in err && err.constraint_name === "gym_run_plans_pkey" ? "elsewhere" : "name_taken";
  }
}

/** A new name, other units, or both; false where the gym has no such plan, "name_taken" where another of
 *  its plans has the name. */
export async function changePlan(
  sql: Sql, gymId: string, planId: string, staffId: string, change: { name?: string; units?: GymRunUnits },
): Promise<boolean | "name_taken"> {
  if (change.name !== undefined) {
    const taken = await sql<{ id: string }[]>`
      SELECT id FROM gym_run_plans WHERE gym_id = ${gymId} AND lower(name) = lower(${change.name}) AND id <> ${planId}`;
    if (taken.length > 0) return "name_taken";
  }
  try {
    const rows = await sql<{ id: string }[]>`
      UPDATE gym_run_plans
      SET name = coalesce(${change.name ?? null}::text, name),
          units = coalesce(${change.units ?? null}::text, units),
          changed_by_user_id = ${staffId}, updated_at = now()
      WHERE gym_id = ${gymId} AND id = ${planId}
      RETURNING id`;
    return rows.length > 0;
  } catch (err) {
    // Two renames to one name at the same instant: the index answers for the second.
    if (isUniqueViolation(err)) return "name_taken";
    throw err;
  }
}

/** One change to a plan's weeks, under a lock on its row: `change` reads the weeks and their layout as they
 *  are and returns the weeks changed, or throws to change nothing. A week added or taken out counts the
 *  layout up. A change id already made is not made again. False where the gym has no such plan. */
export async function changePlanWeeks(
  sql: Sql,
  gymId: string,
  planId: string,
  staffId: string,
  changeId: string,
  change: (weeks: GymRunWeeks, layout: number) => GymRunWeeks,
): Promise<boolean> {
  return await sql.begin(async (tx) => {
    const rows = await tx<{ weeks: unknown; layout: number; made: boolean }[]>`
      SELECT weeks, layout, ${changeId}::uuid = ANY(recent_changes) AS made
      FROM gym_run_plans WHERE gym_id = ${gymId} AND id = ${planId} FOR UPDATE`;
    const row = rows[0];
    if (row === undefined) return false;
    if (row.made) return true;
    const weeks = gymRunWeeksSchema.parse(row.weeks);
    const next = gymRunWeeksSchema.parse(change(weeks, row.layout));
    await tx`
      UPDATE gym_run_plans
      SET weeks = ${tx.json(next)},
          layout = layout + ${next.length === weeks.length ? 0 : 1},
          recent_changes = (${changeId}::uuid || recent_changes)[1:${KEPT_CHANGES}],
          changed_by_user_id = ${staffId},
          updated_at = now()
      WHERE gym_id = ${gymId} AND id = ${planId}`;
    return true;
  });
}

/** False where the gym has no such plan, or it was deleted already. */
export async function deletePlan(sql: Sql, gymId: string, planId: string): Promise<boolean> {
  const rows = await sql<{ id: string }[]>`DELETE FROM gym_run_plans WHERE gym_id = ${gymId} AND id = ${planId} RETURNING id`;
  return rows.length > 0;
}

// ── The day a plan first reached a member (ROADMAP Stage 5 37w): `gym_run_plan_starts` ───────────

/** The member's own rows, by their own id only: each gym's plan and the day it first reached them. */
export async function startsOf(sql: Sql, userId: string): Promise<Map<string, { planId: string; reachedOn: string }>> {
  const rows = await sql<{ gym_id: string; plan_id: string; reached_on: string }[]>`
    SELECT gym_id, plan_id, reached_on::text AS reached_on FROM gym_run_plan_starts WHERE user_id = ${userId}`;
  return new Map(rows.map((r) => [r.gym_id, { planId: r.plan_id, reachedOn: r.reached_on }]));
}

/** This gym's plan reached the member `day`: kept where the row names another plan or none, left as it is where
 *  it already names this one, so the first day stays. The write is one statement on the row's key, so two reads at
 *  once keep one row. The day kept is returned: this one, or the one already there. */
export async function markReached(sql: Sql, userId: string, gymId: string, planId: string, day: string): Promise<string> {
  const rows = await sql<{ reached_on: string }[]>`
    INSERT INTO gym_run_plan_starts (user_id, gym_id, plan_id, reached_on) VALUES (${userId}, ${gymId}, ${planId}, ${day}::date)
    ON CONFLICT (user_id, gym_id) DO UPDATE SET plan_id = EXCLUDED.plan_id, reached_on = EXCLUDED.reached_on, updated_at = now()
    WHERE gym_run_plan_starts.plan_id <> EXCLUDED.plan_id
    RETURNING reached_on::text AS reached_on`;
  const written = rows[0];
  if (written !== undefined) return written.reached_on;
  // The row already named this plan: its own day stands.
  const kept = await sql<{ reached_on: string }[]>`
    SELECT reached_on::text AS reached_on FROM gym_run_plan_starts WHERE user_id = ${userId} AND gym_id = ${gymId}`;
  return kept[0]?.reached_on ?? day;
}
