// P2.6a — nutrition repo: the ONLY file that touches meal_logs /
// meal_log_corrections / user_dishware / body_measurements (v1 §6.2, R4.6).
// Every query is keyed by the owning userId (R3.2). api_cost_events and the
// gym_members spend-time lookup are metering/tenancy tables with no owning
// module yet — written here like prior tasks' disclosed crossings.
// Reformatted to house style at T3 (behavior unchanged; this is the file
// where the tenancy WHEREs live — it must be reviewable at a glance).
import type { Sql, TransactionSql } from "postgres";
import { SAME_WEIGHING_MS, mealItemSchema, sameWeighing, type FoodDayTargets, type MealItem, type MoreNutrients, type WeighInFromApp, type WeighInStatus } from "@app/shared";
import { z } from "zod";
import { shown as shownAppWorkout } from "../appWorkouts/repo.js";
import { dayInTz } from "../gamification/streak.js";
import type { DayTotals } from "./foodWeek.js";
import { itemsVersion } from "./mealEdit.js";
import type { UsdaPortion } from "./measures.js";
import { decideWeighIns, keptKg } from "./weighInsFromApp.js";
import { stem } from "./foods.js";
import { USDA_TIE_KCAL } from "./scanMatch.js";
import { candidateBand, mayBeRespelt, nearestListWord, type ListWord } from "./usdaSpelling.js";
import { usdaWords } from "./usdaWords.js";
import { ownNutritionTargetsSchema, ringTargetsSourceSchema } from "./schemas.js";
import type {
  BodyMeasurementInput,
  DishwareInput,
  OwnNutritionTargets,
  PatchBodyMeasurement,
  PatchDishware,
  RingTargetsSource,
} from "./schemas.js";

/** Reads that run both standalone and inside a tx (postgres.js's Sql and
 *  TransactionSql are siblings, neither assignable to the other). */
export type SqlOrTx = Sql | TransactionSql;

export interface DishwareRow {
  id: string;
  label: string;
  containerClass: string;
  volumeMl: number;
  foodHint: string | null;
  createdAt: Date;
}

export interface MeasurementRow {
  id: string;
  measuredAt: Date;
  weightKg: number | null;
  metrics: Record<string, number>;
  source: string;
  /** Only for a weigh-in from another app (40c): an older phone's list knows no such key. */
  fromApp?: string;
  createdAt: Date;
}

export type MealType = "breakfast" | "lunch" | "dinner" | "snack";
const toMealType = (v: string | null): MealType | null =>
  v === "breakfast" || v === "lunch" || v === "dinner" || v === "snack" ? v : null;

export interface MealRow {
  id: string;
  takenAt: Date;
  mealType: MealType | null;
  mealName: string | null;
  items: MealItem[];
  kcalPoint: number;
  kcalLow: number;
  kcalHigh: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  confirmed: boolean;
  origin: "photo" | "manual";
  portionSource: string;
  nutritionSources: string[];
  calcVersion: number;
}

export interface MealWrite {
  takenAt: Date;
  /** User-chosen label (Kd ruling 2026-07-17); null = unlabeled. */
  mealType: MealType | null;
  mealName: string;
  items: MealItem[];
  origin: "photo" | "manual";
  /** Confirm-time pre-edit estimates for the ESTIMATED items only; a diff
   *  against correctedItems writes a corrections row. */
  originalItems?: MealItem[];
  /** The user's confirmed values for exactly those estimated items — NOT the
   *  whole meal. Card 5c: items the user ADDED by search were never estimated,
   *  so they are excluded here; folding them in would charge their mass to the
   *  draft's rung and corrupt the Stage-5 signal (DECISIONS 2026-07-12 T3
   *  finding 3: the stamp is "the rung that produced the corrected-away
   *  number"). Defaults to items when absent (the manual/no-extras path). */
  correctedItems?: MealItem[];
}

// Stored jsonb was written by our own parser, so failure = DB drift → 500
// (established precedent: surfaced, never silently served).
const parseItems = (value: unknown): MealItem[] => mealItemSchema.array().parse(value);

interface MealDbRow {
  id: string;
  taken_at: Date;
  meal_type: string | null;
  meal_name: string | null;
  items: unknown;
  kcal_point: number;
  kcal_low: number;
  kcal_high: number;
  protein_g: string | null;
  carbs_g: string | null;
  fat_g: string | null;
  confirmed: boolean;
  origin: string;
  portion_source: string;
  nutrition_sources: string[];
  calc_version: number;
}

const toMeal = (r: MealDbRow, items: MealItem[] = parseItems(r.items)): MealRow => ({
  id: r.id,
  takenAt: r.taken_at,
  mealType: toMealType(r.meal_type),
  mealName: r.meal_name,
  items,
  kcalPoint: r.kcal_point,
  kcalLow: r.kcal_low,
  kcalHigh: r.kcal_high,
  proteinG: Number(r.protein_g ?? 0),
  carbsG: Number(r.carbs_g ?? 0),
  fatG: Number(r.fat_g ?? 0),
  confirmed: r.confirmed,
  origin: r.origin === "photo" ? "photo" : "manual",
  portionSource: r.portion_source,
  nutritionSources: r.nutrition_sources,
  calcVersion: r.calc_version,
});

const totals = (items: readonly MealItem[]) => ({
  kcalPoint: items.reduce((n, i) => n + i.kcalPoint, 0),
  kcalLow: items.reduce((n, i) => n + i.kcalLow, 0),
  kcalHigh: items.reduce((n, i) => n + i.kcalHigh, 0),
  proteinG: items.reduce((n, i) => n + i.proteinG, 0).toFixed(1),
  carbsG: items.reduce((n, i) => n + i.carbsG, 0).toFixed(1),
  fatG: items.reduce((n, i) => n + i.fatG, 0).toFixed(1),
});

/** Part 4 §3.6: the row stores the WORST rung used across items. */
const worst = (items: readonly MealItem[]): string =>
  items.some((i) => i.portionSource === "default")
    ? "default"
    : items.some((i) => i.portionSource === "regional_prior")
      ? "regional_prior"
      : "user_dishware";

const sources = (items: readonly MealItem[]): string[] => [...new Set(items.map((i) => i.nutritionSource))];

// ── cost ledger (Part 4 §3.10; v1 §9.3) ─────────────────────────────────────

export async function insertCostEvent(
  sql: Sql,
  input: { userId: string; gymId: string | null; provider: string; tokens: number; costMicro: bigint },
): Promise<void> {
  // cost_micro travels as text→::bigint (postgres.js doesn't parameterize
  // JS bigint by default); stays bigint in the TS domain (R6.1).
  await sql`
    INSERT INTO api_cost_events (user_id, gym_id, feature, provider, units, unit_type, cost_micro)
    VALUES (${input.userId}, ${input.gymId}, 'meal_scan', ${input.provider},
            ${input.tokens}, 'tokens', ${input.costMicro.toString()}::bigint)`;
}

/** Live gym at spend time (§3.10: null for direct consumers). */
export async function getLiveGymId(sql: Sql, userId: string): Promise<string | null> {
  const rows = await sql<{ gym_id: string }[]>`
    SELECT m.gym_id FROM gym_members m
    JOIN gyms g ON g.id = m.gym_id AND g.status = 'active'
    JOIN subscriptions s ON s.owner_type = 'gym' AND s.owner_id = m.gym_id
                         AND s.status IN ('trialing','active','past_due')
    WHERE m.user_id = ${userId} AND m.removed_at IS NULL
    LIMIT 1`;
  return rows[0]?.gym_id ?? null;
}

// ── meals ────────────────────────────────────────────────────────────────────

/** Writes the meal and, where the estimate was changed, its correction. `id` null:
 *  the database makes the id. null back: a meal already has that id. */
async function insertMeal(tx: TransactionSql, userId: string, id: string | null, input: MealWrite): Promise<MealRow | null> {
  const t = totals(input.items);
  const rows = await tx<MealDbRow[]>`
    INSERT INTO meal_logs (id, user_id, taken_at, meal_type, meal_name, items,
                           kcal_point, kcal_low, kcal_high,
                           protein_g, carbs_g, fat_g,
                           confirmed, origin, portion_source, nutrition_sources, calc_version)
    VALUES (COALESCE(${id}::uuid, gen_random_uuid()), ${userId}, ${input.takenAt}, ${input.mealType}, ${input.mealName}, ${tx.json(input.items)},
            ${t.kcalPoint}, ${t.kcalLow}, ${t.kcalHigh},
            ${t.proteinG}, ${t.carbsG}, ${t.fatG},
            true, ${input.origin}, ${worst(input.items)}, ${sources(input.items)}, 1)
    ON CONFLICT (id) DO NOTHING
    RETURNING id, taken_at, meal_type, meal_name, items, kcal_point, kcal_low, kcal_high,
           protein_g, carbs_g, fat_g, confirmed, origin, portion_source,
           nutrition_sources, calc_version`;
  const row = rows[0];
  if (row === undefined) return null;

  // 2B Stage 5: a confirm that changed the estimate records the correction —
  // stamped with the ORIGINAL estimate's rung (T3 P2.6a finding 3: the rung
  // that produced the wrong number is the telemetry signal, not the user's
  // corrected state). Card 5c: the diff is estimate-vs-confirmed for the
  // ESTIMATED items only. An empty originalItems means nothing was estimated
  // (an all-added meal), so there is no correction and no rung to stamp —
  // worst([]) would otherwise fabricate the BEST rung ('user_dishware').
  const corrected = input.correctedItems ?? input.items;
  if (
    input.originalItems !== undefined &&
    input.originalItems.length > 0 &&
    JSON.stringify(input.originalItems) !== JSON.stringify(corrected)
  ) {
    await tx`
      INSERT INTO meal_log_corrections (meal_log_id, field, original, corrected, portion_source)
      VALUES (${row.id}, 'items', ${tx.json(input.originalItems)}, ${tx.json(corrected)},
              ${worst(input.originalItems)})`;
  }
  return toMeal(row);
}

export async function createMeal(sql: Sql, userId: string, input: MealWrite): Promise<MealRow> {
  return await sql.begin(async (tx) => {
    const row = await insertMeal(tx, userId, null, input);
    if (row === null) throw new Error("meal insert returned no row");
    return row;
  });
}

const lockMealId = async (tx: TransactionSql, id: string): Promise<void> => {
  await tx`SELECT pg_advisory_xact_lock(hashtext(${`meal:${id}`}))`;
};

/** A meal saved under the phone's own id (ROADMAP 32a): the same id sent twice is
 *  one meal. `claim` runs once the row is written and before it is kept, so
 *  whatever it throws leaves no meal. `created` false: this person already has
 *  that meal, returned as it is now. null: the id is somebody else's, or a meal
 *  removed (`deleteMeal`): a save that arrives after its meal's removal keeps nothing. */
export async function createMealOnce(
  sql: Sql,
  userId: string,
  id: string,
  input: MealWrite,
  claim?: () => Promise<unknown>,
): Promise<{ meal: MealRow; created: boolean } | null> {
  return await sql.begin(async (tx) => {
    await lockMealId(tx, id);
    const removed = await tx`SELECT 1 FROM meal_removed_ids WHERE id = ${id}`;
    if (removed.length > 0) return null;
    const row = await insertMeal(tx, userId, id, input);
    if (row === null) {
      const kept = await getMeal(tx, userId, id);
      return kept === null ? null : { meal: kept, created: false };
    }
    if (claim !== undefined) await claim();
    return { meal: row, created: true };
  });
}

/** What the person has logged on one day of their own time zone: the calories,
 *  and how many meals. A row logged as a snack, or under `leastMealKcal` (a
 *  coffee, a piece of fruit), is eaten and is not a meal. */
export async function dayEaten(
  sql: Sql,
  userId: string,
  timeZone: string,
  day: string,
  leastMealKcal: number,
): Promise<{ kcal: number; meals: number; proteinG: number }> {
  const rows = await sql<{ kcal: string; meals: string; protein_g: string }[]>`
    SELECT coalesce(sum(kcal_point), 0) AS kcal, coalesce(sum(protein_g), 0) AS protein_g,
           count(*) FILTER (WHERE meal_type IS DISTINCT FROM 'snack' AND kcal_point >= ${leastMealKcal}) AS meals
    FROM meal_logs
    WHERE user_id = ${userId}
      AND taken_at >= (${day}::date - 1)::timestamp AT TIME ZONE 'UTC'
      AND taken_at < (${day}::date + 2)::timestamp AT TIME ZONE 'UTC'
      AND (taken_at AT TIME ZONE ${timeZone})::date = ${day}::date`;
  return { kcal: Number(rows[0]?.kcal ?? 0), meals: Number(rows[0]?.meals ?? 0), proteinG: Number(rows[0]?.protein_g ?? 0) };
}

/** Whether a workout of the person's own ended at or after `since` (and not after `now`):
 *  its end, else its start and length, else its start. A gym workout from a watch is one (40d round one, L3). */
export async function workoutEndedSince(sql: Sql, userId: string, since: Date, now: Date): Promise<boolean> {
  const rows = await sql`
    SELECT 1 FROM workouts
    WHERE user_id = ${userId}
      AND started_at >= ${since}::timestamptz - interval '1 day' AND started_at <= ${now}
      AND coalesce(ended_at, started_at + coalesce(duration_ms, 0) * interval '1 millisecond') BETWEEN ${since} AND ${now}
    UNION ALL
    SELECT 1 FROM app_workouts a
    WHERE a.user_id = ${userId}
      AND a.started_at >= ${since}::timestamptz - interval '1 day' AND a.started_at <= ${now}
      AND a.ended_at BETWEEN ${since} AND ${now}
      AND ${shownAppWorkout(sql)}
    LIMIT 1`;
  return rows.length > 0;
}

/** Whether any meal, anybody's, has that id. */
export async function mealIdTaken(sql: Sql, id: string): Promise<boolean> {
  const rows = await sql`SELECT 1 FROM meal_logs WHERE id = ${id}`;
  return rows.length > 0;
}

/** The person's meal under that id once any save of it under way has ended. */
export async function getMealOnceSaved(sql: Sql, userId: string, id: string): Promise<MealRow | null> {
  return await sql.begin(async (tx) => {
    await lockMealId(tx, id);
    return await getMeal(tx, userId, id);
  });
}

export async function getMeal(sql: SqlOrTx, userId: string, id: string): Promise<MealRow | null> {
  const rows = await sql<MealDbRow[]>`
    SELECT id, taken_at, meal_type, meal_name, items, kcal_point, kcal_low, kcal_high,
             protein_g, carbs_g, fat_g, confirmed, origin, portion_source,
             nutrition_sources, calc_version FROM meal_logs
    WHERE id = ${id} AND user_id = ${userId}`;
  return rows[0] === undefined ? null : toMeal(rows[0]);
}

/** A meal of a page: its row, or null where its stored items cannot be read (the food hunt's B1). */
export interface ListedMeal {
  id: string;
  takenAt: Date;
  row: MealRow | null;
}

/** A page of meals, newest first, none eaten before the plan's `floor` (21e-iv-a). A row whose items cannot be read
 *  costs that row, never the page: it is given as null for the service to leave out and log; a read of one meal, and
 *  every write, still throw. */
export async function listMeals(
  sql: Sql,
  userId: string,
  limit: number,
  cursor: { at: Date; id: string } | null,
  floor: Date | null,
): Promise<ListedMeal[]> {
  const rows = await sql<MealDbRow[]>`
    SELECT id, taken_at, meal_type, meal_name, items, kcal_point, kcal_low, kcal_high,
             protein_g, carbs_g, fat_g, confirmed, origin, portion_source,
             nutrition_sources, calc_version FROM meal_logs
    WHERE user_id = ${userId}
      AND (${cursor === null} OR (taken_at, id) < (${cursor?.at ?? null}, ${cursor?.id ?? null}))
      AND (${floor === null} OR taken_at >= ${floor})
    ORDER BY taken_at DESC, id DESC
    LIMIT ${limit + 1}`;
  return rows.map((r) => {
    const items = mealItemSchema.array().safeParse(r.items);
    return { id: r.id, takenAt: r.taken_at, row: items.success ? toMeal(r, items.data) : null };
  });
}

/** An edit of a meal's items made from a state of them the row no longer holds. */
export class MealChangedError extends Error {
  constructor() {
    super("the meal's items changed since the edit read them");
    this.name = "MealChangedError";
  }
}

/** What a PATCH changes, and only that: a field left out keeps what the row holds
 *  under its lock, never a copy read before it. New items come with the
 *  `itemsVersion` they were worked out from (`readAt`). */
export interface MealPatch {
  takenAt?: Date;
  /** null clears the label. */
  mealType?: MealType | null;
  mealName?: string;
  items?: { items: MealItem[]; readAt: string };
  /** The phone's own id for this change (ROADMAP 32b-ii-a): the same change sent twice is made
   *  once, and the second answer is the meal as it is now. */
  changeId?: string;
}

/** PATCH: corrections rows (originals preserved — P4 doctrine) for every
 *  changed field, stamped with the ORIGINAL items' rung (T3 finding 3). The
 *  patch is laid onto the row as it is under its lock, so two edits of a meal
 *  never write each other's fields back; and new items are checked against the
 *  items they were worked out from, so an edit made from another state of them
 *  — a food added in another tab, or a save that landed a moment before —
 *  throws MealChangedError and writes nothing. */
export async function updateMeal(sql: Sql, userId: string, id: string, patch: MealPatch): Promise<MealRow | null> {
  return await sql.begin(async (tx) => {
    const beforeRows = await tx<(MealDbRow & { last_change_id: string | null })[]>`
      SELECT id, taken_at, meal_type, meal_name, items, kcal_point, kcal_low, kcal_high,
             protein_g, carbs_g, fat_g, confirmed, origin, portion_source,
             nutrition_sources, calc_version, last_change_id FROM meal_logs
      WHERE id = ${id} AND user_id = ${userId} FOR UPDATE`;
    const beforeRaw = beforeRows[0];
    if (beforeRaw === undefined) return null;
    const before = toMeal(beforeRaw);
    // This change was made already: by a send the phone gave up on, which the server still held.
    if (patch.changeId !== undefined && beforeRaw.last_change_id === patch.changeId) return before;
    if (patch.items !== undefined && itemsVersion(before.items) !== patch.items.readAt) throw new MealChangedError();
    const next = {
      takenAt: patch.takenAt ?? before.takenAt,
      mealType: patch.mealType === undefined ? before.mealType : patch.mealType,
      mealName: patch.mealName ?? before.mealName ?? "Meal",
      items: patch.items?.items ?? before.items,
    };
    const t = totals(next.items);
    const originalRung = worst(before.items);

    if (before.mealName !== next.mealName) {
      await tx`
        INSERT INTO meal_log_corrections (meal_log_id, field, original, corrected, portion_source)
        VALUES (${id}, 'meal_name', ${tx.json(before.mealName)}, ${tx.json(next.mealName)}, ${originalRung})`;
    }
    if (before.takenAt.toISOString() !== next.takenAt.toISOString()) {
      await tx`
        INSERT INTO meal_log_corrections (meal_log_id, field, original, corrected, portion_source)
        VALUES (${id}, 'taken_at', ${tx.json(before.takenAt.toISOString())},
                ${tx.json(next.takenAt.toISOString())}, ${originalRung})`;
    }
    if (JSON.stringify(before.items) !== JSON.stringify(next.items)) {
      await tx`
        INSERT INTO meal_log_corrections (meal_log_id, field, original, corrected, portion_source)
        VALUES (${id}, 'items', ${tx.json(before.items)}, ${tx.json(next.items)}, ${originalRung})`;
    }

    // A change with no id of its own (the browser's) keeps the last id: that change, sent again,
    // is still made already, and never writes over this one.
    // meal_type edits get no corrections row: the label is user preference,
    // not a Stage-5 estimation-telemetry signal (2B corrections doctrine).
    const rows = await tx<MealDbRow[]>`
      UPDATE meal_logs SET
        taken_at = ${next.takenAt},
        meal_type = ${next.mealType},
        meal_name = ${next.mealName},
        items = ${tx.json(next.items)},
        kcal_point = ${t.kcalPoint}, kcal_low = ${t.kcalLow}, kcal_high = ${t.kcalHigh},
        protein_g = ${t.proteinG}, carbs_g = ${t.carbsG}, fat_g = ${t.fatG},
        portion_source = ${worst(next.items)},
        nutrition_sources = ${sources(next.items)},
        last_change_id = COALESCE(${patch.changeId ?? null}::uuid, last_change_id)
      WHERE id = ${id} AND user_id = ${userId}
      RETURNING id, taken_at, meal_type, meal_name, items, kcal_point, kcal_low, kcal_high,
             protein_g, carbs_g, fat_g, confirmed, origin, portion_source,
             nutrition_sources, calc_version`;
    const row = rows[0];
    return row === undefined ? null : toMeal(row);
  });
}

/** The foods of the person's newest `meals` meals, newest first (recent foods, 32b-ii-a). */
export async function newestMealItems(sql: Sql, userId: string, meals: number): Promise<{ items: MealItem[] }[]> {
  const rows = await sql<{ items: unknown }[]>`
    SELECT items FROM meal_logs WHERE user_id = ${userId}
    ORDER BY taken_at DESC, id DESC LIMIT ${meals}`;
  return rows.map((r) => ({ items: parseItems(r.items) }));
}

/** The person's meal where its last change is this one (`MealPatch.changeId`), else null. */
export async function mealAfterChange(sql: Sql, userId: string, id: string, changeId: string): Promise<MealRow | null> {
  const rows = await sql<MealDbRow[]>`
    SELECT id, taken_at, meal_type, meal_name, items, kcal_point, kcal_low, kcal_high,
             protein_g, carbs_g, fat_g, confirmed, origin, portion_source,
             nutrition_sources, calc_version FROM meal_logs
    WHERE id = ${id} AND user_id = ${userId} AND last_change_id = ${changeId}`;
  return rows[0] === undefined ? null : toMeal(rows[0]);
}

/** Removes the person's meal and keeps its id for them, under the lock a save of that id
 *  takes, so a save of it still on its way keeps nothing (`createMealOnce`). */
export async function deleteMeal(sql: Sql, userId: string, id: string): Promise<boolean> {
  return await sql.begin(async (tx) => {
    await lockMealId(tx, id);
    const rows = await tx<{ id: string }[]>`
      DELETE FROM meal_logs WHERE id = ${id} AND user_id = ${userId} RETURNING id`;
    if (rows.length === 0) return false;
    await tx`INSERT INTO meal_removed_ids (id, user_id) VALUES (${id}, ${userId}) ON CONFLICT (id) DO NOTHING`;
    return true;
  });
}

// ── dishware (2B Stage 5 rung-1 memory) ─────────────────────────────────────

interface DishwareDbRow {
  id: string;
  label: string;
  container_class: string;
  volume_ml: number;
  food_hint: string | null;
  created_at: Date;
}

const toDishware = (r: DishwareDbRow): DishwareRow => ({
  id: r.id,
  label: r.label,
  containerClass: r.container_class,
  volumeMl: r.volume_ml,
  foodHint: r.food_hint,
  createdAt: r.created_at,
});

export async function listDishware(
  sql: Sql,
  userId: string,
  limit: number,
  cursor: { at: Date; id: string } | null,
): Promise<DishwareRow[]> {
  const rows = await sql<DishwareDbRow[]>`
    SELECT coalesce(standard_id, id) AS id, label, container_class, volume_ml, food_hint, created_at FROM user_dishware
    WHERE user_id = ${userId}
      AND (${cursor === null} OR (created_at, coalesce(standard_id, id)) < (${cursor?.at ?? null}, ${cursor?.id ?? null}))
    ORDER BY created_at DESC, coalesce(standard_id, id) DESC
    LIMIT ${limit + 1}`;
  return rows.map(toDishware);
}

/** Single dish by id, tenant-scoped (Card 5c2 dishware arm). A foreign id
 *  returns null → the caller 400s; never leaks another user's dish. */
export async function getDishware(sql: Sql, userId: string, id: string): Promise<DishwareRow | null> {
  const rows = await sql<DishwareDbRow[]>`
    SELECT coalesce(standard_id, id) AS id, label, container_class, volume_ml, food_hint, created_at FROM user_dishware
    WHERE (id = ${id} OR standard_id = ${id}) AND user_id = ${userId}`;
  const r = rows[0];
  return r === undefined ? null : toDishware(r);
}

/** A dish saved. Under the phone's own id (ROADMAP 32b-ii-b) the same dish sent twice is one dish:
 *  `created` false and the dish as it is now. An id that is somebody else's dish is null. */
export async function createDishware(
  sql: Sql,
  userId: string,
  v: DishwareInput,
  id?: string,
): Promise<{ dish: DishwareRow; created: boolean } | null> {
  const rows = await sql<DishwareDbRow[]>`
    INSERT INTO user_dishware (id, user_id, label, container_class, volume_ml, food_hint)
    VALUES (coalesce(${id ?? null}::uuid, gen_random_uuid()), ${userId}, ${v.label}, ${v.containerClass}, ${v.volumeMl}, ${v.foodHint ?? null})
    ON CONFLICT (id) DO NOTHING
    RETURNING coalesce(standard_id, id) AS id, label, container_class, volume_ml, food_hint, created_at`;
  const r = rows[0];
  if (r !== undefined) return { dish: toDishware(r), created: true };
  if (id === undefined) throw new Error("dishware insert returned no row");
  const kept = await getDishware(sql, userId, id);
  return kept === null ? null : { dish: kept, created: false };
}

export async function updateDishware(
  sql: Sql,
  userId: string,
  id: string,
  v: PatchDishware,
): Promise<DishwareRow | null> {
  const rows = await sql<DishwareDbRow[]>`
    UPDATE user_dishware SET
      label = coalesce(${v.label ?? null}, label),
      container_class = coalesce(${v.containerClass ?? null}, container_class),
      volume_ml = coalesce(${v.volumeMl ?? null}, volume_ml),
      food_hint = CASE WHEN ${v.foodHint !== undefined} THEN ${v.foodHint ?? null} ELSE food_hint END
    WHERE id = ${id} AND user_id = ${userId}
    RETURNING coalesce(standard_id, id) AS id, label, container_class, volume_ml, food_hint, created_at`;
  const r = rows[0];
  return r === undefined ? null : toDishware(r);
}

/** A person's own version of a dish everybody has: changed from what it is now, for them alone. */
export async function changeStandardDish(
  sql: Sql,
  userId: string,
  dish: { id: string; label: string; containerClass: string; volumeMl: number },
  v: PatchDishware,
): Promise<DishwareRow> {
  const rows = await sql<DishwareDbRow[]>`
    INSERT INTO user_dishware (user_id, standard_id, label, container_class, volume_ml, food_hint)
    VALUES (${userId}, ${dish.id}, ${v.label ?? dish.label}, ${v.containerClass ?? dish.containerClass}, ${v.volumeMl ?? dish.volumeMl}, ${v.foodHint ?? null})
    ON CONFLICT (user_id, standard_id) DO UPDATE SET
      label = coalesce(${v.label ?? null}, user_dishware.label),
      container_class = coalesce(${v.containerClass ?? null}, user_dishware.container_class),
      volume_ml = coalesce(${v.volumeMl ?? null}, user_dishware.volume_ml),
      food_hint = CASE WHEN ${v.foodHint !== undefined} THEN ${v.foodHint ?? null} ELSE user_dishware.food_hint END
    RETURNING coalesce(standard_id, id) AS id, label, container_class, volume_ml, food_hint, created_at`;
  const r = rows[0];
  if (r === undefined) throw new Error("dishware upsert returned no row");
  return toDishware(r);
}

/** A dish taken off; for a dish everybody has, the person's own version, so it is as it was. */
export async function deleteDishware(sql: Sql, userId: string, id: string): Promise<boolean> {
  const rows = await sql<{ id: string }[]>`
    DELETE FROM user_dishware WHERE (id = ${id} OR standard_id = ${id}) AND user_id = ${userId} RETURNING id`;
  return rows.length > 0;
}

// ── the rings' own numbers (ROADMAP 7a-iv-e) ────────────────────────────────

/** What a person picked over the macro rings, and what they typed. NO ROW is
 *  the answer everybody starts with — the app's plan — so the reader hands back
 *  that, never a null the callers each have to interpret. */
export interface RingTargetsRow {
  source: RingTargetsSource;
  own: OwnNutritionTargets | null;
}

const NO_RING_PICK: RingTargetsRow = { source: "app", own: null };

/** Parsed through the shared contract rather than trusted: the CHECKs allow a
 *  wider range than the app does (they are rails, not the rule), and a row
 *  outside the contract must fail loud here rather than reach the rings. */
function toRingTargets(r: { source: string; kcal: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null }): RingTargetsRow {
  const own =
    r.kcal === null || r.protein_g === null || r.carbs_g === null || r.fat_g === null
      ? null
      : ownNutritionTargetsSchema.parse({ kcal: r.kcal, proteinG: r.protein_g, carbsG: r.carbs_g, fatG: r.fat_g });
  const source = ringTargetsSourceSchema.parse(r.source);
  // 'own' without numbers is refused by the table's own CHECK; this is the
  // same claim in code, so a row written past it cannot pick a set that is not
  // there.
  return { source: own === null ? "app" : source, own };
}

export async function getRingTargets(sql: SqlOrTx, userId: string): Promise<RingTargetsRow> {
  const rows = await sql<{ source: string; kcal: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null }[]>`
    SELECT source, kcal, protein_g, carbs_g, fat_g FROM user_nutrition_targets WHERE user_id = ${userId}`;
  const r = rows[0];
  return r === undefined ? NO_RING_PICK : toRingTargets(r);
}

/** Store the pick. `own` null leaves whatever numbers are already there
 *  (switching back to the app's plan keeps them, RULINGS 2026-09-17); a set of
 *  numbers replaces them. One row per person, so this is an upsert keyed on the
 *  owner — there is no id a request could name. */
export async function putRingTargets(
  sql: Sql,
  userId: string,
  source: RingTargetsSource,
  own: OwnNutritionTargets | null,
): Promise<RingTargetsRow> {
  const rows = await sql<{ source: string; kcal: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null }[]>`
    INSERT INTO user_nutrition_targets (user_id, source, kcal, protein_g, carbs_g, fat_g)
    VALUES (${userId}, ${source}, ${own?.kcal ?? null}, ${own?.proteinG ?? null}, ${own?.carbsG ?? null}, ${own?.fatG ?? null})
    ON CONFLICT (user_id) DO UPDATE SET
      source = ${source},
      kcal = CASE WHEN ${own !== null} THEN ${own?.kcal ?? null} ELSE user_nutrition_targets.kcal END,
      protein_g = CASE WHEN ${own !== null} THEN ${own?.proteinG ?? null} ELSE user_nutrition_targets.protein_g END,
      carbs_g = CASE WHEN ${own !== null} THEN ${own?.carbsG ?? null} ELSE user_nutrition_targets.carbs_g END,
      fat_g = CASE WHEN ${own !== null} THEN ${own?.fatG ?? null} ELSE user_nutrition_targets.fat_g END,
      updated_at = now()
    RETURNING source, kcal, protein_g, carbs_g, fat_g`;
  const r = rows[0];
  if (r === undefined) throw new Error("ring targets upsert returned no row");
  return toRingTargets(r);
}

// ── your week in food (ROADMAP 34f-i) ───────────────────────────────────────

/** Each day of `from` to `to` (the person's own time zone) on which they logged a
 *  meal, added up by the database: the meals, the four figures, whether a food is the
 *  scanner's estimate, and fibre and salt with the foods that lack them. The
 *  taken_at bounds are a day wider each side, so the index serves and every zone's
 *  day is inside them. */
export async function foodDays(
  sql: SqlOrTx,
  userId: string,
  timeZone: string,
  from: string,
  to: string,
): Promise<DayTotals[]> {
  const rows = await sql<{
    day: string; meals: number; kcal: number; protein_g: string; carbs_g: string; fat_g: string; about: boolean;
    fiber: string; fiber_unknown: number; sodium: string; sodium_unknown: number;
  }[]>`
    SELECT m.day::text AS day, count(*)::int AS meals, sum(m.kcal_point)::int AS kcal,
           coalesce(sum(m.protein_g), 0)::text AS protein_g, coalesce(sum(m.carbs_g), 0)::text AS carbs_g,
           coalesce(sum(m.fat_g), 0)::text AS fat_g, bool_or(i.estimate) AS about,
           coalesce(sum(i.fiber), 0)::text AS fiber, sum(i.fiber_unknown)::int AS fiber_unknown,
           coalesce(sum(i.sodium), 0)::text AS sodium, sum(i.sodium_unknown)::int AS sodium_unknown
    FROM (
      SELECT (taken_at AT TIME ZONE ${timeZone})::date AS day, kcal_point, protein_g, carbs_g, fat_g, items
      FROM meal_logs
      WHERE user_id = ${userId}
        AND taken_at >= (${from}::date - 1)::timestamp AT TIME ZONE 'UTC'
        AND taken_at < (${to}::date + 2)::timestamp AT TIME ZONE 'UTC'
        AND (taken_at AT TIME ZONE ${timeZone})::date BETWEEN ${from}::date AND ${to}::date
    ) m
    CROSS JOIN LATERAL (
      SELECT coalesce(bool_or(e->>'nutritionSource' = 'estimate'), false) AS estimate,
             sum((e->'more'->>'fiberG')::numeric) AS fiber,
             count(*) FILTER (WHERE e->'more'->>'fiberG' IS NULL) AS fiber_unknown,
             sum((e->'more'->>'sodiumMg')::numeric) AS sodium,
             count(*) FILTER (WHERE e->'more'->>'sodiumMg' IS NULL) AS sodium_unknown
      FROM jsonb_array_elements(m.items) e
    ) i
    GROUP BY m.day
    ORDER BY m.day`;
  return rows.map((r) => ({
    day: r.day, meals: r.meals, kcal: r.kcal,
    proteinG: Number(r.protein_g), carbsG: Number(r.carbs_g), fatG: Number(r.fat_g), about: r.about,
    fiberG: { amount: Number(r.fiber), notKnown: r.fiber_unknown },
    sodiumMg: { amount: Number(r.sodium), notKnown: r.sodium_unknown },
  }));
}

/** The protein eaten on each day with a meal, by the day of the person's own time zone: every day they ever logged. */
export async function proteinByDay(sql: SqlOrTx, userId: string, timeZone: string): Promise<{ day: string; proteinG: number }[]> {
  const rows = await sql<{ day: string; protein_g: string }[]>`
    SELECT (taken_at AT TIME ZONE ${timeZone})::date::text AS day, coalesce(sum(protein_g), 0)::text AS protein_g
    FROM meal_logs WHERE user_id = ${userId} GROUP BY 1`;
  return rows.map((r) => ({ day: r.day, proteinG: Number(r.protein_g) }));
}

/** The targets kept on each of the days `from` to `to`. */
export async function keptDayTargets(sql: SqlOrTx, userId: string, from: string, to: string): Promise<Map<string, FoodDayTargets>> {
  const rows = await sql<{ day: string; kcal: number; protein_g: number; carbs_g: number; fat_g: number }[]>`
    SELECT day::text AS day, kcal, protein_g, carbs_g, fat_g FROM food_day_targets
    WHERE user_id = ${userId} AND day BETWEEN ${from}::date AND ${to}::date`;
  return new Map(rows.map((r) => [r.day, { kcal: r.kcal, proteinG: r.protein_g, carbsG: r.carbs_g, fatG: r.fat_g }]));
}

/** Keep the day's targets as they are now; a later keep that day replaces them. */
export async function keepDayTargets(sql: SqlOrTx, userId: string, day: string, t: FoodDayTargets): Promise<void> {
  await sql`
    INSERT INTO food_day_targets (user_id, day, kcal, protein_g, carbs_g, fat_g)
    VALUES (${userId}, ${day}::date, ${t.kcal}, ${t.proteinG}, ${t.carbsG}, ${t.fatG})
    ON CONFLICT (user_id, day) DO UPDATE SET
      kcal = EXCLUDED.kcal, protein_g = EXCLUDED.protein_g, carbs_g = EXCLUDED.carbs_g,
      fat_g = EXCLUDED.fat_g, updated_at = now()`;
}


// ── body measurements (Part 4 §3.6) — THE ONE SOURCE OF BODY WEIGHT ─────────

const metricsSchema = z.record(z.string(), z.number().nonnegative());

interface MeasurementDbRow {
  id: string;
  measured_at: Date;
  weight_kg: string | null;
  metrics: unknown;
  source: string;
  from_app: string | null;
  created_at: Date;
}

const toMeasurement = (r: MeasurementDbRow): MeasurementRow => ({
  id: r.id,
  measuredAt: r.measured_at,
  weightKg: r.weight_kg === null ? null : Number(r.weight_kg),
  metrics: metricsSchema.parse(r.metrics),
  source: r.source,
  ...(r.from_app === null ? {} : { fromApp: r.from_app }),
  createdAt: r.created_at,
});

/** The `source` of a measurement the person typed on a form (onboarding
 *  screen 2, PATCH /v1/users/me) rather than logged as a weigh-in. It shows in
 *  their history marked "typed by me". A row with this source and NO weight is
 *  the record of the person clearing their weight on purpose. */
export const TYPED_WEIGHT_SOURCE = "self_reported";

/** THE ONE RULE (Kd ruling 2026-09-10, redesigned the same day): body weight
 *  lives in this history and NOWHERE ELSE. The person's current weight is the
 *  newest row that SAYS SOMETHING about weight — a weigh-in that carries one,
 *  or a typed row, which may carry none (that is a clear). There is no copy of
 *  the number (the `users.weight_kg` cache went with migration 0027), so every
 *  reader — the profile, the onboarding answers, the workout calories, the
 *  macro rings — calls this and cannot disagree with the history.
 *
 *  So a deleted mis-entry falls back to the weight before it, never to a
 *  blank while a weighed row remains, and never to a weight the person had
 *  already cleared (the clear is itself a row, and the newest one). A
 *  weightless row (waist only) is never picked up. */
export async function currentWeightKg(sql: SqlOrTx, userId: string): Promise<number | null> {
  const rows = await sql<{ weight_kg: string | null }[]>`
    SELECT weight_kg FROM body_measurements
    WHERE user_id = ${userId} AND (weight_kg IS NOT NULL OR source = ${TYPED_WEIGHT_SOURCE})
    ORDER BY measured_at DESC, id DESC LIMIT 1`;
  const r = rows[0];
  return r === undefined || r.weight_kg === null ? null : Number(r.weight_kg);
}

/** The users row joined to its newest weight-bearing row, or to nothing (the
 *  four nullable columns are the LEFT JOIN's empty side). */
interface NewestWeightRow {
  id: string | null;
  weight_kg: string | null;
  source: string | null;
  created_at: Date | null;
  timezone: string | null;
}

/** A weight typed on screen 2 or PATCH /v1/users/me, or cleared there
 *  (`null`). Callers hold the person's users row (active, FOR NO KEY UPDATE)
 *  for the whole transaction; that is what refuses a deleted account and
 *  serialises this with any other save. The read below still asks for an
 *  active account, so a caller that forgot would write nothing.
 *
 *  - The number the history ALREADY SHOWS, from any row, writes nothing. A
 *    form that echoes the weight it loaded (the web's profile form sends
 *    every field on every save) must not leave a "typed by me" entry the
 *    person never typed: such an entry outranks the weigh-in it copied, so
 *    deleting that weigh-in as a mistake would keep the mistake alive — the
 *    opposite of the ruling. The same goes for a clear when there is no
 *    weight to clear.
 *  - Otherwise, when the newest weight-bearing row is the person's own typed
 *    row from TODAY (their zone; the row's own created_at, which is never in
 *    the future), it is edited in place: a save-as-you-go screen sending
 *    70 → 71 → 72 in a minute leaves ONE entry saying 72, never three
 *    "weigh-ins" of which two are numbers the person never had.
 *  - Otherwise a NEW typed row — a number, or none for a clear — dated so that
 *    it is the newest of everything this person has: `now()`, or one second
 *    after their newest entry when one is dated ahead of the clock (a weigh-in
 *    may be dated up to 24 h in the future; it must not outrank what was
 *    typed today). */
export async function recordTypedWeight(
  tx: TransactionSql,
  userId: string,
  weightKg: number | null,
): Promise<void> {
  const rows = await tx<NewestWeightRow[]>`
    SELECT m.id, m.weight_kg, m.source, m.created_at, u.timezone
    FROM users u
    LEFT JOIN LATERAL (
      SELECT id, weight_kg, source, created_at FROM body_measurements
      WHERE user_id = u.id AND (weight_kg IS NOT NULL OR source = ${TYPED_WEIGHT_SOURCE})
      ORDER BY measured_at DESC, id DESC LIMIT 1) m ON true
    WHERE u.id = ${userId} AND u.status = 'active'`;
  const newest = rows[0];
  if (newest === undefined) return; // not an active account: nothing is written
  const current = newest.weight_kg === null ? null : Number(newest.weight_kg);
  if (current === weightKg) return;

  const zone = newest.timezone ?? "UTC";
  const typedToday =
    newest.id !== null &&
    newest.source === TYPED_WEIGHT_SOURCE &&
    newest.created_at !== null &&
    dayInTz(newest.created_at, zone) === dayInTz(new Date(), zone);
  if (typedToday) {
    await tx`
      UPDATE body_measurements SET weight_kg = ${weightKg}
      WHERE id = ${newest.id} AND user_id = ${userId}`;
  } else {
    // GREATEST ignores a NULL, so a person with no history gets now().
    await tx`
      INSERT INTO body_measurements (user_id, measured_at, weight_kg, metrics, source)
      VALUES (${userId},
              GREATEST(now(), (SELECT max(measured_at) FROM body_measurements WHERE user_id = ${userId}) + interval '1 second'),
              ${weightKg}, ${tx.json({})}, ${TYPED_WEIGHT_SOURCE})`;
  }
}

/** Thrown by the three history writes when the account is not active: a
 *  request that passed sign-in and then queued behind the account's deletion.
 *  The service turns it into the 401 every request after a deletion gets. */
export class AccountNotActiveError extends Error {
  constructor() {
    super("account is not active");
    this.name = "AccountNotActiveError";
  }
}

/** The active-account gate for the three history writes below. Locks the
 *  users row for the transaction, so a deletion (an UPDATE of that row)
 *  cannot land between this check and the write. NO KEY UPDATE, not FOR
 *  UPDATE: every foreign-key check on this user elsewhere (a meal logged, a
 *  workout synced) takes KEY SHARE, which FOR UPDATE would make wait. */
async function lockOwner(tx: TransactionSql, userId: string): Promise<void> {
  const rows = await tx<{ id: string }[]>`
    SELECT id FROM users WHERE id = ${userId} AND status = 'active' FOR NO KEY UPDATE`;
  if (rows.length === 0) throw new AccountNotActiveError();
}

/** A page of the person's body measurements, newest first, none measured before the plan's `floor` (21e-iv-a). */
export async function listMeasurements(
  sql: Sql,
  userId: string,
  limit: number,
  cursor: { at: Date; id: string } | null,
  floor: Date | null,
): Promise<MeasurementRow[]> {
  const rows = await sql<MeasurementDbRow[]>`
    SELECT id, measured_at, weight_kg, metrics, source, from_app, created_at FROM body_measurements
    WHERE user_id = ${userId}
      AND (${cursor === null} OR (measured_at, id) < (${cursor?.at ?? null}, ${cursor?.id ?? null}))
      AND (${floor === null} OR measured_at >= ${floor})
    ORDER BY measured_at DESC, id DESC
    LIMIT ${limit + 1}`;
  return rows.map(toMeasurement);
}

/** Two different people sending one id wait for each other here; one person's own saves and removals
 *  are already in turn under `lockOwner`. */
const lockMeasurementId = async (tx: TransactionSql, id: string): Promise<void> => {
  await tx`SELECT pg_advisory_xact_lock(hashtext(${`measurement:${id}`}))`;
};

/** A weighing logged in KWAZO takes the place of the scale's own copy of it (`sameWeighing`) brought in just before (40f,
 *  L1), as the copy is not kept where the logged one came first. One the person has changed or added to since stays.
 *  Kept as removed with its time and weight, so no app's copy comes back. Under `lockOwner`. */
async function dropCopiesOf(tx: TransactionSql, userId: string, logged: { atMs: number; kg: number }): Promise<void> {
  const near = await tx<{ id: string; measured_at: Date; weight_kg: string }[]>`
    SELECT id, measured_at, weight_kg FROM body_measurements
    WHERE user_id = ${userId} AND source = ${FROM_APP_SOURCE} AND weight_kg IS NOT NULL
      AND app_measured_at IS NULL AND metrics = '{}'::jsonb
      AND measured_at BETWEEN ${new Date(logged.atMs - SAME_WEIGHING_MS)} AND ${new Date(logged.atMs + SAME_WEIGHING_MS)}`;
  const copies = near.filter((r) => sameWeighing(logged, { atMs: r.measured_at.getTime(), kg: Number(r.weight_kg) }));
  if (copies.length === 0) return;
  await tx`DELETE FROM body_measurements WHERE user_id = ${userId} AND id IN ${tx(copies.map((c) => c.id))}`;
  await tx`
    INSERT INTO body_measurement_removed_ids ${tx(copies.map((c) => ({ id: c.id, user_id: userId, measured_at: c.measured_at, weight_kg: c.weight_kg })))}
    ON CONFLICT (id) DO NOTHING`;
}

/** Throws AccountNotActiveError for an account that is not active. With the phone's own id
 *  (ROADMAP 35c-ii) the same id sent twice is one entry, answered as it is now; null: the id is
 *  somebody else's, or an entry removed (`deleteMeasurement`), and nothing is kept. */
export async function createMeasurement(
  sql: Sql,
  userId: string,
  v: BodyMeasurementInput,
): Promise<MeasurementRow | null> {
  return await sql.begin(async (tx) => {
    await lockOwner(tx, userId);
    const id = v.id ?? null;
    if (id !== null) {
      await lockMeasurementId(tx, id);
      const removed = await tx`SELECT 1 FROM body_measurement_removed_ids WHERE id = ${id}`;
      if (removed.length > 0) return null;
    }
    const rows = await tx<MeasurementDbRow[]>`
      INSERT INTO body_measurements (id, user_id, measured_at, weight_kg, metrics, source)
      VALUES (COALESCE(${id}::uuid, gen_random_uuid()), ${userId}, ${new Date(v.measuredAt)}, ${v.weightKg ?? null}, ${tx.json(v.metrics)}, ${v.source})
      ON CONFLICT (id) DO NOTHING
      RETURNING id, measured_at, weight_kg, metrics, source, from_app, created_at`;
    const r = rows[0];
    if (r !== undefined) {
      const logged = toMeasurement(r);
      if (logged.weightKg !== null) await dropCopiesOf(tx, userId, { atMs: logged.measuredAt.getTime(), kg: logged.weightKg });
      return logged;
    }
    if (id === null) throw new Error("measurement insert returned no row");
    const kept = await tx<MeasurementDbRow[]>`
      SELECT id, measured_at, weight_kg, metrics, source, from_app, created_at FROM body_measurements
      WHERE id = ${id} AND user_id = ${userId}`;
    return kept[0] === undefined ? null : toMeasurement(kept[0]);
  });
}

/** Null when the row is not this person's. Throws AccountNotActiveError for
 *  an account that is not active. A weigh-in from another app keeps the time and weight its app saved the first time
 *  either is changed, so another app's copy of it is still known (40f, L2). */
export async function updateMeasurement(
  sql: Sql,
  userId: string,
  id: string,
  v: PatchBodyMeasurement,
): Promise<MeasurementRow | null> {
  const changesWeighing = v.measuredAt !== undefined || v.weightKg !== undefined;
  return await sql.begin(async (tx) => {
    await lockOwner(tx, userId);
    const rows = await tx<MeasurementDbRow[]>`
      UPDATE body_measurements SET
        app_measured_at = CASE WHEN ${changesWeighing} AND source = ${FROM_APP_SOURCE} AND weight_kg IS NOT NULL
                               THEN coalesce(app_measured_at, measured_at) ELSE app_measured_at END,
        app_weight_kg = CASE WHEN ${changesWeighing} AND source = ${FROM_APP_SOURCE} AND weight_kg IS NOT NULL
                             THEN coalesce(app_weight_kg, weight_kg) ELSE app_weight_kg END,
        measured_at = coalesce(${v.measuredAt === undefined ? null : new Date(v.measuredAt)}, measured_at),
        weight_kg = CASE WHEN ${v.weightKg !== undefined} THEN ${v.weightKg ?? null} ELSE weight_kg END,
        metrics = coalesce(${v.metrics === undefined ? null : tx.json(v.metrics)}, metrics)
      WHERE id = ${id} AND user_id = ${userId}
      RETURNING id, measured_at, weight_kg, metrics, source, from_app, created_at`;
    const r = rows[0];
    return r === undefined ? null : toMeasurement(r);
  });
}

/** False when the row is not this person's. Throws AccountNotActiveError for
 *  an account that is not active. */
export async function deleteMeasurement(sql: Sql, userId: string, id: string): Promise<boolean> {
  return await sql.begin(async (tx) => {
    await lockOwner(tx, userId);
    await lockMeasurementId(tx, id);
    const rows = await tx<{ source: string; measured_at: Date; weight_kg: string | null }[]>`
      DELETE FROM body_measurements WHERE id = ${id} AND user_id = ${userId}
      RETURNING source, coalesce(app_measured_at, measured_at) AS measured_at, coalesce(app_weight_kg, weight_kg) AS weight_kg`;
    const gone = rows[0];
    if (gone === undefined) return false;
    // A weigh-in from another app (40c): the same weighing, saved by a second app, never comes back either.
    const weighing = gone.source === FROM_APP_SOURCE && gone.weight_kg !== null;
    await tx`
      INSERT INTO body_measurement_removed_ids (id, user_id, measured_at, weight_kg)
      VALUES (${id}, ${userId}, ${weighing ? gone.measured_at : null}, ${weighing ? gone.weight_kg : null})
      ON CONFLICT (id) DO NOTHING`;
    return true;
  });
}

/** The `source` of a weigh-in brought in from another app through Google Health Connect (ROADMAP 40c). */
export const FROM_APP_SOURCE = "health_connect";

/** Weighings from another app (ROADMAP 40c), each kept once (`decideWeighIns`): under the person's own lock, so two sends
 *  at once, or a send and a removal, are decided one after the other. Throws AccountNotActiveError for an account that is
 *  not active. What became of each, by id. */
export async function saveWeighInsFromApp(
  sql: Sql,
  userId: string,
  list: readonly WeighInFromApp[],
  now: Date,
): Promise<Map<string, WeighInStatus>> {
  return await sql.begin(async (tx) => {
    await lockOwner(tx, userId);
    const ids = list.map((w) => w.id);
    const incoming = list.map((w) => ({ id: w.id, atMs: Date.parse(w.measuredAt), kg: w.weightKg }));
    const times = incoming.map((w) => w.atMs);
    const lo = new Date(Math.min(...times) - SAME_WEIGHING_MS);
    const hi = new Date(Math.max(...times) + SAME_WEIGHING_MS);
    const known = await tx<{ id: string; mine: boolean }[]>`
      SELECT id, user_id = ${userId} AS mine FROM body_measurements WHERE id = ANY(${ids}::uuid[])`;
    const removed = await tx<{ id: string; mine: boolean }[]>`
      SELECT id, user_id = ${userId} AS mine FROM body_measurement_removed_ids WHERE id = ANY(${ids}::uuid[])`;
    // A weigh-in from an app that the person has changed since is known by what its app saved.
    const near = await tx<{ measured_at: Date; weight_kg: string }[]>`
      SELECT coalesce(app_measured_at, measured_at) AS measured_at, coalesce(app_weight_kg, weight_kg) AS weight_kg
      FROM body_measurements
      WHERE user_id = ${userId} AND coalesce(app_weight_kg, weight_kg) IS NOT NULL
        AND (measured_at BETWEEN ${lo} AND ${hi} OR app_measured_at BETWEEN ${lo} AND ${hi})`;
    const nearRemoved = await tx<{ measured_at: Date; weight_kg: string }[]>`
      SELECT measured_at, weight_kg FROM body_measurement_removed_ids
      WHERE user_id = ${userId} AND weight_kg IS NOT NULL AND measured_at BETWEEN ${lo} AND ${hi}`;
    const weighing = (r: { measured_at: Date; weight_kg: string }) => ({ atMs: r.measured_at.getTime(), kg: Number(r.weight_kg) });
    const decided = decideWeighIns(
      incoming,
      {
        // An id somebody else removed is theirs: answered as their live one is, and never added for this person.
        kept: new Map([...known.map((r): [string, "mine" | "other"] => [r.id, r.mine ? "mine" : "other"]), ...removed.filter((r) => !r.mine).map((r): [string, "other"] => [r.id, "other"])]),
        removedIds: new Set(removed.filter((r) => r.mine).map((r) => r.id)),
        weighings: near.map(weighing),
        removedWeighings: nearRemoved.map(weighing),
      },
      now.getTime(),
    );
    const adding = list.filter((w) => decided.get(w.id) === "added");
    if (adding.length === 0) return decided;
    const inserted = await tx<{ id: string }[]>`
      INSERT INTO body_measurements ${tx(
        adding.map((w) => ({
          id: w.id,
          user_id: userId,
          measured_at: new Date(w.measuredAt),
          weight_kg: keptKg(w.weightKg),
          source: FROM_APP_SOURCE,
          from_app: w.appName,
          from_package: w.app,
        })),
      )}
      ON CONFLICT (id) DO NOTHING
      RETURNING id`;
    // Somebody else's id, written since it was read: never this person's to add.
    const wrote = new Set(inserted.map((r) => r.id));
    for (const w of adding) if (!wrote.has(w.id)) decided.set(w.id, "refused");
    return decided;
  });
}

// ── the USDA food table (ROADMAP 7a-iii-a) ───────────────────────────────────
// PUBLIC DATA, NO OWNER: `usda_foods` is the one table here whose rows belong to
// nobody, so these are the only queries in this file with no tenancy WHERE.
// Nothing a person owns is reachable through them, and nothing here writes —
// `tools/import-usda.ts` is the table's only writer.

/** A USDA food as the search box and the food resolver read it. A figure the
 *  release does not measure is null; 7a-v shows the twelve beyond the macros,
 *  which is why only what a `FoodReference` carries is selected here. */
export interface UsdaFoodRow {
  fdcId: number;
  release: string;
  description: string;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number | null;
  servingGrams: number;
  servingUnit: string;
}

/** At most this many words of a query reach the index; a search box query is
 *  capped at 100 characters upstream, and ten words is far past a food's name. */
const MAX_SEARCH_WORDS = 10;

/** A query's words, cut by the one rule that also stored the description's
 *  (`usdaWords.ts`): accents folded, lower case, letters and digits, a decimal
 *  point kept inside a number — the index is built from the description folded
 *  the same way (`search_text`), so "jalapeño" typed finds "Jalapeno". That rule
 *  is what makes the tsquery safe too — `&`, `|`, `!`, `(`, `)`, `:` and `*`
 *  separate words here, so no typed text can ever become a tsquery operator, and
 *  the result still crosses to Postgres as a parameter. */
export const usdaSearchWords = (query: string): string[] => usdaWords(query).slice(0, MAX_SEARCH_WORDS);

/** EVERY typed word must match, the last one as a prefix so the box answers
 *  while it is still being typed ("cappucc" finds "Coffee, Cappuccino").
 *  Null where nothing typed is searchable. English stop words are not in the
 *  index at all, so Postgres drops them from the query too: "milk of a cow"
 *  searches milk and cow, and a query of nothing but stop words matches
 *  nothing rather than everything. */
export function usdaTsQuery(query: string): string | null {
  const words = usdaSearchWords(query);
  return words.length === 0 ? null : tsQueryOf(words);
}

const tsQueryOf = (words: readonly string[], lastAsStart = true): string =>
  words.map((word, at) => (lastAsStart && at === words.length - 1 ? `${word}:*` : word)).join(" & ");

const usdaRow = (r: {
  fdc_id: number; release: string; description: string; kcal: number; protein_g: number;
  carbs_g: number; fat_g: number; fiber_g: number | null; serving_grams: number; serving_unit: string;
}): UsdaFoodRow => ({
  fdcId: r.fdc_id, release: r.release, description: r.description, kcal: r.kcal,
  proteinG: r.protein_g, carbsG: r.carbs_g, fatG: r.fat_g, fiberG: r.fiber_g,
  servingGrams: r.serving_grams, servingUnit: r.serving_unit,
});

type UsdaColumns = Parameters<typeof usdaRow>[0];

/** The search box's USDA rung. These rows carry no physical sanity bound, as a
 *  packaged product does (`openfoodfacts.adapter.ts` refuses over 1,000 kcal or
 *  a macro over 100 g per 100 g): Open Food Facts is crowd-edited and a prank
 *  value can be written into it, while these are a government release loaded by
 *  one tool. Measured over both releases on 2026-09-16: the highest is 902 kcal
 *  per 100 g (beef tallow, and lard), and no macro exceeds 100 g.
 *
 *  A food with no energy, protein, carbohydrate or
 *  fat figure cannot be priced into a meal, so neither this nor the lookup below
 *  ever offers one: exactly one food is in that state, FNDDS 2705383 "Milk,
 *  human" (measured 2026-09-16).
 *
 *  THE FOOD ITSELF FIRST, THEN THE DISHES MADE FROM IT. USDA names a food
 *  "head, then qualifiers" — "Pumpkin, cooked" is the vegetable, "Muffin,
 *  pumpkin" is a muffin — so what a person typed is matched against the head of
 *  the description, in three steps, before anything else is considered:
 *    1. the head IS what was typed ("pumpkin" → "Pumpkin, cooked"; "orange
 *       juice" → "Orange juice, 100%, NFS", never "Orange, canned, juice pack");
 *    2. failing that, the description STARTS with what was typed, which is what
 *       keeps the answers steady while a word is still half-typed;
 *    3. failing that, its first word is the first word typed, which is what
 *       orders a query of two words USDA writes with a comma between them
 *       ("rice brown" → "Rice, brown, cooked, …", never "Beans and brown rice").
 *  Without this a two-word dish and a two-word ingredient tie, and USDA's own id
 *  decides: "pumpkin" answered Muffin, Bread, Cookie, Pie and Pancakes before
 *  the vegetable, and "banana" answered Banana split (measured 2026-09-16).
 *
 *  Then FNDDS before SR Legacy — the survey release
 *  describes food as people eat it — then the fewest-worded description, which
 *  is the plainest entry ("Coffee, Cappuccino" before "Coffee, Cappuccino,
 *  decaffeinated, with non-dairy milk"), then USDA's own id so two equal rows
 *  never swap places between searches.
 *
 *  The three head steps compare against `search_text` and `first_word`, which the
 *  importer folded by the same rule as the typed words, so an accent on either
 *  side changes no step. The words hold nothing but letters, digits and a decimal
 *  point, so they carry no `%` or `_` into `LIKE`. Measured through this function against the
 *  loaded table 2026-09-16: a word a person really types answers in 6–9 ms, and
 *  the widest word in either release ("cooked", 2,448 rows) in 20 ms.
 *
 *  Each step is tried with the words as typed and with their singular, by the food
 *  list's own rule (`stem`), so "eggs" finds "Egg, whole, raw" as "egg" does, and
 *  Eggnog never comes first by having fewer words (the food hunt's D1). The `WHERE`
 *  is Postgres's own, which already reads a plural as its word. */
export async function searchUsdaFoods(sql: SqlOrTx, query: string, limit: number): Promise<UsdaFoodRow[]> {
  const words = usdaSearchWords(query);
  if (words.length === 0 || limit < 1) return [];
  const found = await usdaFoodsForWords(sql, words, limit);
  if (found.length > 0) return found;
  const respelt = await respeltWords(sql, words);
  return respelt === null ? [] : await usdaFoodsForWords(sql, respelt.words, limit, !respelt.lastSwapped);
}

/** A typed word the food list does not know, read as the word it nearly is (ROADMAP 43c):
 *  "biriyani" searches as "biryani". Asked only when the words as typed find nothing, so a
 *  search that finds a food is never changed; and of those words, only one the index finds
 *  no food for ALONE (the last as the start of a word, as the search reads it) is respelt,
 *  so a word any food's description holds ("ham", "rice", "eggs" by Postgres's own English
 *  reading) never is, a food that cannot be priced included. The rule is `usdaSpelling.ts`.
 *
 *  A swapped last word is searched WHOLE: nothing starts with what was typed, and the list's
 *  word as a start finds every word it begins ("reis" read as "res" would find fifteen
 *  Restaurant dishes). Null when no word changed. Two statements for each word asked: a
 *  query of ten unknown words is 26 ms in all (measured on the full list, 2026-12-21), one that
 *  finds a food none. */
async function respeltWords(sql: SqlOrTx, words: readonly string[]): Promise<{ words: string[]; lastSwapped: boolean } | null> {
  const asked = words.map((word, at) => ({ word, query: at === words.length - 1 ? `${word}:*` : word })).filter((w) => mayBeRespelt(w.word));
  if (asked.length === 0) return null;
  const swaps = new Map<string, string>();
  for (const { word, query } of asked) {
    // One word at a time, and COUNTED: the index answers a count, where an EXISTS, or a
    // tsquery read from a row of the same statement, is planned as a read of every food once
    // the statement is prepared (20 ms, measured 2026-12-21). A stop word ("with", "from")
    // is not in the index at all, and reads as known.
    const [alone] = await sql<{ indexed: boolean; foods: number }[]>`
      SELECT to_tsvector('english', ${word}) <> ''::tsvector AS indexed, count(*)::int AS foods
      FROM usda_foods WHERE search @@ to_tsquery('english', ${query})`;
    if (alone === undefined || !alone.indexed || alone.foods > 0) continue;
    const band = candidateBand(word);
    const near = await sql<ListWord[]>`
      SELECT word, foods FROM usda_words
      WHERE word = ${band.other ?? ""}
         OR (left(word, 1) = ${band.first} AND length(word) BETWEEN ${band.shortest} AND ${band.longest})`;
    const nearest = nearestListWord(word, near);
    // The list's word goes into the tsquery: it must be one search word, as a typed one is.
    if (nearest !== null && usdaWords(nearest).join(" ") === nearest) swaps.set(word, nearest);
  }
  if (swaps.size === 0) return null;
  return { words: words.map((word) => swaps.get(word) ?? word), lastSwapped: swaps.has(words.at(-1) ?? "") };
}

async function usdaFoodsForWords(sql: SqlOrTx, words: readonly string[], limit: number, lastAsStart = true): Promise<UsdaFoodRow[]> {
  const tsQuery = tsQueryOf(words, lastAsStart);
  const typed = words.join(" ");
  const firstWord = words[0] ?? "";
  const single = words.map(stem).join(" ");
  const firstSingle = stem(firstWord);
  const rows = await sql<UsdaColumns[]>`
    SELECT fdc_id, release, description, kcal, protein_g, carbs_g, fat_g, fiber_g, serving_grams, serving_unit
    FROM usda_foods
    WHERE search @@ to_tsquery('english', ${tsQuery})
      AND kcal IS NOT NULL AND protein_g IS NOT NULL AND carbs_g IS NOT NULL AND fat_g IS NOT NULL
    ORDER BY (search_text = ${typed} OR search_text LIKE ${`${typed},%`} OR search_text = ${single} OR search_text LIKE ${`${single},%`}) DESC,
             (search_text LIKE ${`${typed}%`} OR search_text LIKE ${`${single}%`}) DESC,
             (first_word = ${firstWord} OR first_word = ${firstSingle}) DESC,
             (release = 'fndds') DESC, (release = 'cofid') ASC, word_count ASC, fdc_id ASC
    LIMIT ${limit}`;
  return rows.map(usdaRow);
}

/** How a scanned food's name found its USDA row: the whole description is that
 *  name · the description's head (up to its first comma) is · every word of the
 *  name is in the description, which starts with one of them. */
export type UsdaScanMatch = "name" | "head" | "words";

/** The USDA food a scan's canonical_hint names, or null (ROADMAP 7a-iii-b). One
 *  row, not a list: a scan cannot ask the person which of ten they meant, and a
 *  wrong food is worse than none, so the rule is narrower than the search box's.
 *
 *  1. THE FOOD ITSELF BY NAME: the whole description, or its head — USDA writes a
 *     food "head, then qualifiers", so "Pumpkin, cooked" is the vegetable a hint
 *     "pumpkin" means and "Banana, raw" the fruit, where "Banana split" is a dish.
 *     The whole description first, then the head.
 *  2. EVERY WORD: every word of the hint is in the description, and the
 *     description's FIRST word is one of the hint's — both stemmed by Postgres's
 *     English dictionary, which built the index, so "eggs" is "egg" and
 *     "strawberries" "strawberry" on both sides. The first-word rule is what keeps
 *     a dish made from a food from standing for it: "roasted potatoes" finds
 *     "Potato, roasted, NFS", and "banana" alone never finds "Bread, banana".
 *  Within either step, the entries the name finds equally are the same food made
 *  different ways — "Radishes, raw" at 16 kcal per 100 g and "Radishes, pickled" at
 *  34 — and the model's own energy (`seen`) says which is on the plate:
 *  3. AS NEAR AS THE ESTIMATE CAN TELL: every entry within `seen.slack` of the
 *     model's energy (its error), and every entry within 10 kcal of the nearest
 *     one (`USDA_TIE_KCAL`), is as near, and the plainest of them wins, as below.
 *     So a few kcal never name a way of cooking the photo does not show — pumpkin seen at 100 is "Pumpkin, cooked" (52), not
 *     "Pumpkin, canned, cooked" (56) — and "egg" at 140 is never "Egg, whole, raw,
 *     frozen, salted, pasteurized" (138). An entry past both is not, however plain:
 *     radishes at 16 are "Radishes, raw" (16), never "Radishes, pickled" (34), and
 *     mushrooms at 80 "Mushrooms, fresh, cooked with oil" (70), never "Mushrooms,
 *     pickled" (46). The step still comes first, and the nearest is measured within
 *     it: the energy only chooses among entries the name supports, so "apple" at 52
 *     is "Apple, raw" (61) where it was "Apple, dried" (243), and "orange" at 47
 *     stays "Orange, raw" where the nearest of every match would be "Orange juice,
 *     100%, NFS" (measured on the loaded table, 2026-09-16).
 *  Then the survey release (FNDDS) before SR Legacy, the fewest-worded description,
 *  and USDA's id, so a scan reads the same food every time. With no estimate
 *  (`seen` null) the order is that alone. A food with no energy or macro figure
 *  cannot be priced, and is never an answer.
 *
 *  The words are cut by the one rule the search and the importer share
 *  (`usdaWords.ts`): letters, digits and a decimal point, so neither `to_tsquery`
 *  nor `LIKE` receives an operator from the model's text. */
export async function usdaFoodForScan(
  sql: SqlOrTx,
  hint: string,
  seen: { kcal: number; slack: number } | null,
): Promise<{ food: UsdaFoodRow; match: UsdaScanMatch } | null> {
  const words = usdaSearchWords(hint);
  if (words.length === 0) return null;
  const named = words.join(" ");
  // With no estimate both are null, so every distance is null and every row ties.
  const kcal = seen?.kcal ?? null;
  const slack = seen?.slack ?? null;
  const rows = await sql<(UsdaColumns & { match: UsdaScanMatch })[]>`
    WITH matched AS (
      SELECT fdc_id, release, description, kcal, protein_g, carbs_g, fat_g, fiber_g, serving_grams, serving_unit, word_count,
             CASE WHEN search_text = ${named} THEN 0
                  WHEN search_text LIKE ${`${named},%`} THEN 1
                  ELSE 2 END AS step,
             abs(kcal - ${kcal}::float8) AS distance
      FROM usda_foods
      WHERE search @@ to_tsquery('english', ${words.join(" & ")})
        AND (search_text = ${named} OR search_text LIKE ${`${named},%`}
             OR to_tsvector('english', first_word) @@ to_tsquery('english', ${words.join(" | ")}))
        AND kcal IS NOT NULL AND protein_g IS NOT NULL AND carbs_g IS NOT NULL AND fat_g IS NOT NULL
        -- USDA's two releases only: the scan's rules were made and checked on their names. The UK's
        -- table (ROADMAP 43d) is for the search; read by these rules a plate's "Whole chicken" was
        -- its raw chicken and a "Grilled sausage" its beef sausage.
        AND release <> 'cofid'
    )
    SELECT fdc_id, release, description, kcal, protein_g, carbs_g, fat_g, fiber_g, serving_grams, serving_unit,
           CASE step WHEN 0 THEN 'name' WHEN 1 THEN 'head' ELSE 'words' END AS match
    FROM matched
    ORDER BY step ASC,
             (distance <= greatest(${slack}::float8, min(distance) OVER (PARTITION BY step) + ${USDA_TIE_KCAL}::float8)) DESC,
             (release = 'fndds') DESC, word_count ASC, fdc_id ASC
    LIMIT 1`;
  const r = rows[0];
  return r === undefined ? null : { food: usdaRow(r), match: r.match };
}

/** The release a canonical names. The table stores SR Legacy as `sr_legacy`;
 *  a canonical spells it `sr`, as the curated list's citations do. `cofid` is the UK's
 *  table (ROADMAP 43d), ranked after USDA's two where a search finds both. */
const CANONICAL_RELEASES: ReadonlyMap<string, string> = new Map([
  ["sr", "sr_legacy"],
  ["fndds", "fndds"],
  ["cofid", "cofid"],
]);

const USDA_CANONICAL = /^usda_(sr|fndds|cofid)_(\d{1,10})$/;

/** `usda_foods.fdc_id` is an `integer` column, so an id past its range is not a
 *  food — and asking anyway is not a miss but a database error ("value
 *  2147483648 is out of range for type integer"), which would reach a person as
 *  a 500 for a canonical anyone can type. */
const MAX_FDC_ID = 2_147_483_647;

/** `usda_sr_167512` / `usda_fndds_2710472`. A saved meal keeps this, and comes
 *  back to the same row for as long as the release carries it. */
export const usdaCanonical = (row: { fdcId: number; release: string }): string =>
  `usda_${row.release === "fndds" || row.release === "cofid" ? row.release : "sr"}_${String(row.fdcId)}`;

/** A canonical of the USDA table, read: its release and id, or null. */
function usdaCanonicalParts(canonical: string): { release: string; fdcId: number } | null {
  const parsed = USDA_CANONICAL.exec(canonical);
  const release = CANONICAL_RELEASES.get(parsed?.[1] ?? "");
  const fdcId = Number(parsed?.[2] ?? NaN);
  if (release === undefined || !Number.isInteger(fdcId) || fdcId < 1 || fdcId > MAX_FDC_ID) return null;
  return { release, fdcId };
}

/** The FDC id a canonical of the USDA table names, or null for any other. */
export const usdaFdcId = (canonical: string): number | null => usdaCanonicalParts(canonical)?.fdcId ?? null;

/** The household measures of these USDA entries, by FDC id, each in USDA's own
 *  order (ROADMAP 7a-iv-a). An id the table does not hold has none. */
export async function usdaPortionsFor(sql: SqlOrTx, fdcIds: readonly number[]): Promise<Map<number, UsdaPortion[]>> {
  const ids = [...new Set(fdcIds)].filter((id) => Number.isInteger(id) && id >= 1 && id <= MAX_FDC_ID);
  const byFood = new Map<number, UsdaPortion[]>();
  if (ids.length === 0) return byFood;
  const rows = await sql<{ fdc_id: number; seq_num: number; amount: number | null; unit: string; gram_weight: number }[]>`
    SELECT fdc_id, seq_num, amount, unit, gram_weight
    FROM usda_food_portions
    WHERE fdc_id = ANY(${ids}::int[])
    ORDER BY fdc_id, seq_num`;
  for (const r of rows) {
    const portions = byFood.get(r.fdc_id) ?? [];
    portions.push({ seqNum: r.seq_num, amount: r.amount, unit: r.unit, gramWeight: r.gram_weight });
    byFood.set(r.fdc_id, portions);
  }
  return byFood;
}

/** The ten further figures per 100 g of these USDA entries, by FDC id (ROADMAP
 *  34a), in USDA's own units, which are the units they are kept in. NULL is "the
 *  release does not measure this" and stays null; unsaturated fat is mono and
 *  poly together, and not known where either is. An id the table does not hold
 *  has no entry. */
export async function usdaMoreFor(sql: SqlOrTx, fdcIds: readonly number[]): Promise<Map<number, MoreNutrients>> {
  const ids = [...new Set(fdcIds)].filter((id) => Number.isInteger(id) && id >= 1 && id <= MAX_FDC_ID);
  const byFood = new Map<number, MoreNutrients>();
  if (ids.length === 0) return byFood;
  const rows = await sql<{
    fdc_id: number; fiber_g: number | null; sugars_g: number | null; sat_fat_g: number | null; mono_fat_g: number | null; poly_fat_g: number | null; sodium_mg: number | null;
    potassium_mg: number | null; calcium_mg: number | null; iron_mg: number | null; magnesium_mg: number | null; vitamin_d_ug: number | null;
  }[]>`
    SELECT fdc_id, fiber_g, sugars_g, sat_fat_g, mono_fat_g, poly_fat_g, sodium_mg, potassium_mg, calcium_mg, iron_mg, magnesium_mg, vitamin_d_ug
    FROM usda_foods
    WHERE fdc_id = ANY(${ids}::int[])`;
  for (const r of rows) {
    byFood.set(r.fdc_id, {
      fiberG: r.fiber_g, sugarsG: r.sugars_g, satFatG: r.sat_fat_g,
      unsatFatG: r.mono_fat_g === null || r.poly_fat_g === null ? null : r.mono_fat_g + r.poly_fat_g,
      sodiumMg: r.sodium_mg, potassiumMg: r.potassium_mg,
      calciumMg: r.calcium_mg, ironMg: r.iron_mg, magnesiumMg: r.magnesium_mg, vitaminDUg: r.vitamin_d_ug,
    });
  }
  return byFood;
}

/** The one food a canonical names, or null. The release is part of the WHERE,
 *  not decoration: `usda_fndds_167512` must never answer with SR Legacy's
 *  167512 just because the id happens to exist. */
export async function usdaFoodByCanonical(sql: SqlOrTx, canonical: string): Promise<UsdaFoodRow | null> {
  const parts = usdaCanonicalParts(canonical);
  if (parts === null) return null;
  const { release, fdcId } = parts;
  const rows = await sql<UsdaColumns[]>`
    SELECT fdc_id, release, description, kcal, protein_g, carbs_g, fat_g, fiber_g, serving_grams, serving_unit
    FROM usda_foods
    WHERE fdc_id = ${fdcId} AND release = ${release}
      AND kcal IS NOT NULL AND protein_g IS NOT NULL AND carbs_g IS NOT NULL AND fat_g IS NOT NULL`;
  const r = rows[0];
  return r === undefined ? null : usdaRow(r);
}
