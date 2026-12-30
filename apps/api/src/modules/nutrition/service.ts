// P2.6a — nutrition service: orchestration for Part 2B §3's five-stage
// pipeline. Photos are NEVER persisted or logged (2B §3.4 guarantee — ruled
// precedence over v1 §6.1's R2 path); the image exists only as a request
// value handed to the vision adapter. Reformatted to house style at T3.
import { randomUUID } from "node:crypto";
import { labelFoodParamSchema, labelNeedsWeight, packagedFactsSchema, panelOfLabel, type LabelDraft, type LabelFoodSave, type WeighInFromApp, type WeighInsFromAppResponse } from "@app/shared";
import * as labelRepo from "./labelRepo.js";
import { numbersFit } from "./packagedRows.js";
import type { LabelReader, LabelResult } from "./vision.adapter.js";
import { createHash, randomBytes } from "node:crypto";
import type { FastifyBaseLogger } from "fastify";
import type { Sql } from "postgres";
import { z } from "zod";
import {
  AI_PHOTOS_NOT_AGREED,
  AI_PHOTOS_WORDS,
  DIET_LABEL_CAUTION,
  FOOD_ALLERGY_CAUTION,
  MAX_ITEM_GRAMS,
  MEAL_SCAN_SAVE_SECONDS,
  MEAL_SCAN_TTL_SECONDS,
  MORE_NOT_KNOWN,
  MOST_KCAL_PER_100G,
  PRO_ONLY,
  mealItemSchema,
  isNoValueWord,
  mealIdeasResponseSchema,
  type FoodDayTargets,
  type FoodWeekResponse,
  moreForGrams,
  moreNutrientsSchema,
  shownFoodName,
  standardDish,
  type ChosenItem,
  type FoodMeasure,
  type FoodSearchItem,
  type RecentFood,
  type LoggedMeasure,
  type Meal,
  type MealIdeasResponse,
  type MealChoice,
  type MealItem,
  type OwnFoodItem,
  type MealPhotoItem,
  type Per100g,
  type VisionEvidence,
  isOwnFood,
  planItemChoice,
  classifyBarcode,
  type BarcodeReply,
  type MoreNutrients,
} from "@app/shared";
import type { RedisLike } from "../../redis.js";
import { onMealLogged } from "../gamification/service.js";
import { proFeaturesOf } from "../entitlements/service.js";
import { refundUse, type CountedUse } from "../quotas/service.js";
import { dayInTz, hourInTz, safeTimeZone } from "../gamification/streak.js";
import { aiPhotosAllowed } from "../users/repo.js";
import { getUserFoodAnswers, getUserPlanAndCutRules, getUserSyncContext } from "../users/service.js";
import { AFTER_WORKOUT_MS, LEAST_MEAL_KCAL, regionOf, suggestAfterWorkout, suggestMeals, type AfterWorkoutIdea, type DayNumbers } from "./suggest.js";
import { ownTargetsHeld, targetsFromPlan } from "./targets.js";
import { daysOnProtein, foodWeek, spanDays } from "./foodWeek.js";
import { CURATED_FOODS, curatedPieceFdcId, curatedUsdaFdcId, findCurated, findCuratedVersions, holdsEveryWord, searchCurated, slug } from "./foods.js";
import { GRAM, dishwareGrams, foodMeasures, gramsPerMl, measureGrams, scanStart, startingMeasure, type UsdaPortion } from "./measures.js";
import type { FoodReference, FoodSearchProvider } from "./openfoodfacts.adapter.js";
import { packagedRowsFor } from "./packagedRepo.js";
import { usdaWords } from "./usdaWords.js";
import { isPackagedCanonical, packagedCode, packagedFoodOf, type PackagedFood } from "./packagedRows.js";
import { itemsVersion, ownPer100g, savedPlaces } from "./mealEdit.js";
import { getDietPlan as getStoredDietPlan } from "./dietPlanRepo.js";
import { RECENT_MEALS_READ, recentFoods, type RecentPick } from "./recentFoods.js";
import * as repo from "./repo.js";
import { ESTIMATE_CANONICAL_PREFIX, checkedPrice, closeFoodsOf, estimateFood, isPlainMatch, offeredFoodsOf, priceScannedFood, seenNameOf, type ScanLookups, type ScanPrice } from "./scanMatch.js";
import type {
  ConfirmMealRequest, CreateDishwareRequest, ManualMealRequest, MealEditItem, MealEditPreviewRequest, MealPreview, NoDeficitReason, NutritionTargetsResponse,
  OwnTargetsHeld, PatchMealRequest, PlanResponse, PreviewMealRequest, PutNutritionTargetsRequest,
} from "./schemas.js";
import {
  MEAL_VISION_MODELS,
  VisionProviderError,
  visionCostMicro,
  type MatchAnswer,
  type MatchChecker,
  type MealVisionModel,
  type VisionProvider,
  type VisionResult,
  type VisionUsage,
} from "./vision.adapter.js";

export const RETAKE_TTL_SECONDS = MEAL_SCAN_TTL_SECONDS;
/** A scan's draft, kept until it is saved, which takes it, or a day has passed: a phone that logged
 *  the meal with no signal sends it later (ROADMAP Stage 5 33b-i). */
const SCAN_TTL_SECONDS = MEAL_SCAN_SAVE_SECONDS;
const FOOD_CACHE_TTL_SECONDS = 24 * 60 * 60;
const CALC_VERSION = 1;

/** Typed failure for the central mapper (R8.1); messages client-safe. */
export class NutritionError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "NutritionError";
  }
}

/** A scan that failed, with the free retry the person holds next. §3.5: a photo
 *  the scanner could not read answers 422 "retake_required" with a single-use
 *  retake token (null when this attempt already rode one — tokens never chain
 *  for a photo); a label that gives no weight for its serving answers 422
 *  "label_no_weight" the same way. A scan the scanner failed answers 503,
 *  "scanner_unavailable" (busy) or "nutrition_unavailable", with a new free retry
 *  only where the scan rode one; a scan it counted is given back instead (scanFailed). */
export class ScanFailedError extends NutritionError {
  constructor(
    readonly retakeToken: string | null,
    message: string,
    statusCode: 403 | 422 | 503 = 422,
    code: "retake_required" | "label_no_weight" | "scanner_unavailable" | "nutrition_unavailable" | typeof AI_PHOTOS_NOT_AGREED = "retake_required",
  ) {
    super(statusCode, code, message);
    this.name = "ScanFailedError";
  }
}

const SCAN_UNAVAILABLE = "Meal scanning is temporarily unavailable.";
const SCAN_BUSY = "Meal scanning is busy right now. Please try again in a minute.";

export interface NutritionDeps {
  sql: Sql;
  redis: RedisLike;
  /** null = the scanner model's key unset → scanning 503s cleanly, rest of module works. */
  vision: VisionProvider | null;
  /** The match check on the scanner's model (ROADMAP 33a-ii); null with the key unset,
   *  where no scan runs either, and in tests that price by the tables alone. */
  matchChecker: MatchChecker | null;
  /** Reads a pack's label (ROADMAP 33b-iii-c), on the scanner's model and key. */
  labels: LabelReader | null;
  /** The configured scanner model: it prices and names every ledger row. */
  visionModel: MealVisionModel;
  foods: FoodSearchProvider;
  log: FastifyBaseLogger;
  /** Sends a fault nobody expected to Sentry, with its request id. */
  reportError: (err: unknown, requestId: string) => void;
}

// Internal draft/cache parser consumes the stable nutrition fields and strips
// the curated list's own diet and citation.
const foodSchema = z.object({
  canonical: z.string(),
  name: z.string(),
  // Physical per-100g bounds (T3 manual-off-foods): a cached entry breaching
  // them fails the parse and degrades to a re-search, never into a meal.
  kcal: z.number().min(0).max(1000),
  proteinG: z.number().min(0).max(100),
  carbsG: z.number().min(0).max(100),
  fatG: z.number().min(0).max(100),
  fiberG: z.number().min(0).max(100).nullable(),
  serving: z.number(),
  unit: z.string(),
  source: z.enum(["curated", "openfoodfacts", "usda", "estimate", "label"]),
  more: moreNutrientsSchema.optional(),
  pack: z.object({ grams: z.number().positive().max(MAX_ITEM_GRAMS), volume: z.boolean() }).optional(),
  packaged: packagedFactsSchema.optional(),
});

const draftSchema = z
  .object({
    userId: z.uuid(),
    mealName: z.string(),
    foods: z.array(foodSchema),
    items: z.array(
      z
        .object({
          canonical: z.string(),
          gramsPoint: z.number(),
          gramsRange: z.tuple([z.number(), z.number()]),
          portionSource: z.enum(["user_dishware", "regional_prior", "default"]),
          seenAs: z.string().min(1).max(200).optional(),
        })
        .strict(),
    ),
  })
  .strict();
type Draft = z.infer<typeof draftSchema>;

const token = (): string => randomBytes(32).toString("base64url");
const digest = (v: string): string => createHash("sha256").update(v).digest("hex");
const retakeKey = (userId: string, v: string): string => `meal-retake:${userId}:${digest(v)}`;
const scanKey = (userId: string, v: string): string => `meal-scan:${userId}:${digest(v)}`;

/** One ledger row per provider response (v1 §9.3). Standalone insert: a scan
 *  persists no companion rows at spend time (ruled — DECISIONS 2026-07-12). */
async function ledger(deps: NutritionDeps, userId: string, usage: VisionUsage): Promise<void> {
  await repo.insertCostEvent(deps.sql, {
    userId,
    gymId: await repo.getLiveGymId(deps.sql, userId),
    provider: `${MEAL_VISION_MODELS[deps.visionModel].provider}:${deps.visionModel}`,
    tokens: usage.tokensIn + usage.tokensOut,
    costMicro: visionCostMicro(deps.visionModel, usage.tokensIn, usage.tokensOut),
  });
}

async function issueRetake(deps: NutritionDeps, userId: string): Promise<string> {
  const value = token();
  const stored = await deps.redis.setex(retakeKey(userId, value), RETAKE_TTL_SECONDS, "1");
  if (!stored) throw new NutritionError(503, "quota_unavailable", "Meal scanning is temporarily unavailable.");
  return value;
}

/** How many of one person's scans may fail at the scanner within
 *  SCANNER_PAUSE_SECONDS of the first; after that their scans are refused before
 *  they take anything until those seconds are up, so a scanner that keeps
 *  failing is not called for nothing, nor kept at its limit by one person. The
 *  pause is shorter than a free retry lasts, so one given back as it begins
 *  outlives it. */
export const MAX_SCANNER_FAILURES = 3;
export const SCANNER_PAUSE_SECONDS = 5 * 60;
const scannerFailuresKey = (userId: string): string => `meal-scanner-failures:${userId}`;
/** Set while a failure in this person's count was no outage (a refusal, or a fault of our own). */
const scannerRefusedKey = (userId: string): string => `meal-scanner-refused:${userId}`;
/** A refusal goes to Sentry at most once an hour for each reason: one dead key, met by every member, is one
 *  email and a handful of events a day, never the plan's monthly allowance. */
export const REFUSAL_REPORT_SECONDS = 60 * 60;
const refusalReportedKey = (reason: string): string => `meal-scanner-refusal-reported:${reason}`;

/** Why this person's scans are paused: "outage", where every failure was the scanner's own and a few
 *  minutes may mend it; "refused", where one was a refusal or a fault, which no wait mends, so nothing
 *  promises a time; null, not paused. Redis down reads as not paused: the free retry and the scan count
 *  that come next both fail closed. */
export async function scannerPause(deps: Pick<NutritionDeps, "redis">, userId: string): Promise<"outage" | "refused" | null> {
  const failures = await deps.redis.get(scannerFailuresKey(userId));
  if (failures === null || Number(failures) < MAX_SCANNER_FAILURES) return null;
  return (await deps.redis.get(scannerRefusedKey(userId))) === null ? "outage" : "refused";
}

/** A scan the scanner answered starts the count of failures again: only failures in a row pause.
 *  A count that cannot be cleared is left to run out by itself. */
async function scannerAnswered(deps: Pick<NutritionDeps, "redis">, userId: string): Promise<void> {
  await Promise.all([scannerFailuresKey(userId), scannerRefusedKey(userId)].map((key) => deps.redis.del(key).catch(() => undefined)));
}

/** What a scan took from the person before it ran: the free retry it rode, or
 *  one of their scans, counted under its quota key with its row in metered_uses. */
export type ScanPaidWith = { retake: true } | { counted: CountedUse };

/** Gives the person back what a failed scan took: the scan it counted, or, for
 *  a scan that rode a free retry, a new free retry, returned for the response. */
async function giveBack(deps: NutritionDeps, userId: string, paidWith: ScanPaidWith): Promise<string | null> {
  if ("retake" in paidWith) return await issueRetake(deps, userId);
  if (!(await refundUse(deps, userId, paidWith.counted))) {
    deps.log.warn({ event: "nutrition.scan_refund_failed", userId }, "a failed scan could not be given back");
  }
  return null;
}

/** Asked again as a photo is about to go to OpenAI (41n, round one H1): its person may have turned it off since the request
 *  came in. Nothing is sent, and what the scan took is given back. */
async function requireAgreed(deps: NutritionDeps, userId: string, paidWith: ScanPaidWith): Promise<void> {
  if ((await aiPhotosAllowed(deps.sql, userId)).food) return;
  throw new ScanFailedError(await giveBack(deps, userId, paidWith), AI_PHOTOS_WORDS.updateApp, 403, AI_PHOTOS_NOT_AGREED);
}

/** Atomic single-use consume (Lua GET+DEL). Redis down → fail closed. */
export async function consumeRetake(deps: NutritionDeps, userId: string, value: string): Promise<boolean> {
  const taken = await deps.redis.take(retakeKey(userId, value));
  if (taken === null) throw new NutritionError(503, "quota_unavailable", "Meal scanning is temporarily unavailable.");
  if (taken === undefined) throw new NutritionError(400, "invalid_retake", "Invalid or expired retake token.");
  return true;
}

// ── food search (our list → USDA's table → our copy of the packaged lists) ──

const foodRefKey = (canonical: string): string => `food:ref:${digest(canonical.toLowerCase())}`;

/** What a canonical of the food table looks like (`usda_sr_...`, `usda_fndds_...`, and the UK's
 *  `usda_cofid_...`, ROADMAP 43d). */
const USDA_CANONICAL_PREFIX = /^usda_(?:sr|fndds|cofid)_/;

/** Card-5b smoke finding: every food a search RETURNS must stay resolvable by
 *  its canonical afterwards — the manual-log/preview path looks foods up by
 *  canonical. So each returned food is also cached individually under its
 *  canonical. */
async function rememberFoods(deps: NutritionDeps, foods: readonly FoodReference[]): Promise<void> {
  // First-wins within a batch: if OFF ever yields same-canonical products
  // (code-less fallback slugs), the entry the user SEES ranked first is the
  // one that must resolve on save (T3 manual-off-foods).
  const seen = new Set<string>();
  await Promise.all(
    foods
      .filter((food) => (seen.has(food.canonical) ? false : (seen.add(food.canonical), true)))
      .map((food) => deps.redis.setex(foodRefKey(food.canonical), FOOD_CACHE_TTL_SECONDS, JSON.stringify(food))),
  );
}

async function canonicalCached(deps: NutritionDeps, canonical: string): Promise<FoodReference | null> {
  const raw = await deps.redis.get(foodRefKey(canonical));
  if (raw === null) return null;
  try {
    const parsed = foodSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** A packaged search's answer, kept briefly so the first person pays for a common word. Keyed on the words, so
 *  punctuation cannot ask the same thing again. Short, so a pick is priced as shown after the nightly update. */
const FOOD_SEARCH_CACHE_SECONDS = 5 * 60;

async function cachedExternal(deps: NutritionDeps, query: string, limit: number): Promise<FoodReference[]> {
  const key = `food:pack:${digest(`${usdaWords(query).join(" ")}:${String(limit)}`)}`;
  const cached = await deps.redis.get(key);
  if (cached !== null) {
    try {
      const parsed = foodSchema.array().safeParse(JSON.parse(cached));
      if (parsed.success) return parsed.data;
    } catch {
      /* corrupt cache degrades to provider */
    }
  }
  const found = await deps.foods.search(query, limit);
  if (found.length > 0) {
    await deps.redis.setex(key, FOOD_SEARCH_CACHE_SECONDS, JSON.stringify(found));
    await rememberFoods(deps, found);
  }
  return found;
}

/** A curated food as the search box receives it: the fields every food has,
 *  without the list's diet and citation, which no response contract carries. */
const asReference = ({ canonical, name, kcal, proteinG, carbsG, fatG, fiberG, serving, unit, source }: FoodReference): FoodReference =>
  ({ canonical, name, kcal, proteinG, carbsG, fatG, fiberG, serving, unit, source });

/** A USDA table row as the search box receives it. Its name is USDA's own
 *  description; the screen says where it came from, which is what USDA asks in
 *  return for the data (RULINGS 2026-09-16). */
const asUsdaReference = (row: repo.UsdaFoodRow): FoodReference => ({
  canonical: repo.usdaCanonical(row),
  name: row.description,
  kcal: row.kcal,
  proteinG: row.proteinG,
  carbsG: row.carbsG,
  fatG: row.fatG,
  fiberG: row.fiberG,
  serving: row.servingGrams,
  unit: row.servingUnit,
  source: "usda",
});

/** Kd's ruling, 2026-09-16: OUR LIST FIRST, then USDA, then packaged products.
 *  405 of the list's 410 foods copy their numbers from a USDA entry, so the
 *  order costs nothing in accuracy and puts a plain name ("Paneer") ahead of a
 *  technical one; the five that do not are the foods where USDA's own entry is
 *  wrong for how they are made here (its paneer is worked out from milk and
 *  vinegar and keeps the milk's sugar, 22.5 g of carbohydrate per 100 g, against
 *  CoFID's nine analysed samples at 0.9 g), and those must not be outranked by
 *  the entry Kd rejected on 2026-09-14. USDA then fills what the list lacks,
 *  which is 13,225 foods of it.
 *
 *  THE LAST FEW PLACES ARE HELD FOR A PACKAGED PRODUCT. Rank is not room: with
 *  13,225 USDA foods a GENERIC word filled every place and a jar never appeared
 *  at all (measured 2026-09-16 against the loaded table, in a box of 15: "milk"
 *  10 curated + 5 USDA, "peanut butter" 2 + 13, "greek yogurt" 1 + 14 — nought
 *  left over each time), which shrank a rung nobody ruled out. So USDA fills the
 *  page only down to `PACKAGED_RESERVE`, and those places go to the packaged lists
 *  where they have something to put in them — still last, as Kd ruled. Nothing is
 *  held back from a brand: a query USDA cannot answer ("yakult" 0 rows, "oreo"
 *  2, "nutella" 2) still gives the whole page to packaged products.
 *
 *  The reserve is never more of the box than USDA keeps: at most half of the
 *  places left, so a rung below never outnumbers the one above it when both
 *  could fill the box. Four places left read two USDA foods and two jars, not
 *  one and three; where the curated list has nearly filled the box ("bread"
 *  leaves two places), one goes to USDA and one to a jar; and a single place is
 *  USDA's. */
const PACKAGED_RESERVE = 3;

/** The person's own recent foods (32b-ii-a): one read of their newest meals, nobody else's, and
 *  each food's measures now, with ONE read of the USDA measures they share, as a logged food's are
 *  (`mealMeasures`). A food no table has any more is left out: added again, nothing would price it.
 *  Where it was last had by a saved dish, or by a measure that is no longer one of its own, it starts
 *  where the search starts it, at a count of it where it has one (32b-ii-b; the phone opens it at
 *  that dish where the person still has one of that name). */
export async function recentFoodsOf(deps: NutritionDeps, userId: string): Promise<RecentFood[]> {
  const found: { pick: RecentPick; food: FoodReference }[] = [];
  for (const pick of recentFoods(await repo.newestMealItems(deps.sql, userId, RECENT_MEALS_READ))) {
    // Found by its own name in our tables or the cache only: never searched for outside, where a
    // product of a similar name would be listed as the person's food.
    // A packaged product no list holds any more is not offered again: nothing would price it.
    const food = isPackagedCanonical(pick.canonical) || pick.canonical.startsWith(LABEL_CANONICAL_PREFIX) ? await findFood(deps, pick.canonical, false, userId) : await foodOfItem(deps, userId, pick.item, pick.canonical, false);
    if (food !== null) found.push({ pick, food });
  }
  const measures = await measuresOf(deps, found.map((f) => f.food));
  return found.flatMap(({ pick, food }, at) => {
    const own = measures[at] ?? [];
    if (own.length === 0) return [];
    const byDish = pick.item.measure?.id === "dish";
    const add = !byDish && own.some((m) => m.id === pick.add.measure) ? pick.add : startingMeasure(servingOfFood(food), own);
    return [{ ...pick, add, measures: own, ...(food.packaged === undefined ? {} : { kcal: food.kcal, packaged: food.packaged }) }];
  });
}

export async function searchFoods(deps: NutritionDeps, query: string, limit: number): Promise<FoodSearchItem[]> {
  return await withMeasures(deps, await searchFoodReferences(deps, query, limit));
}

async function searchFoodReferences(deps: NutritionDeps, query: string, limit: number): Promise<FoodReference[]> {
  const local = searchCurated(query, limit).map(asReference);
  if (local.length >= limit) return local;
  const room = limit - local.length;
  const usda = (await repo.searchUsdaFoods(deps.sql, query, room)).map(asUsdaReference);
  // What USDA leaves, or the reserve, whichever is larger. The reserve itself is
  // never more than half of what is left.
  const reserve = Math.min(PACKAGED_RESERVE, Math.floor(room / 2));
  const packagedRoom = Math.max(room - usda.length, reserve);
  const external = packagedRoom > 0 ? await cachedExternal(deps, query, packagedRoom) : [];
  const usdaKeeps = Math.max(0, room - external.length);
  return [...local, ...usda.slice(0, usdaKeeps), ...external].slice(0, limit);
}

// ── measures (ROADMAP 7a-iv-a; RULINGS 2026-09-16, the portion redesign) ─────

/** The USDA entry whose household measures a food has: the food itself, for one
 *  of the USDA table's; the entry it cites, for one of our list's; none for a
 *  packaged product or a scan's estimate. */
const measuresEntry = (food: FoodReference): number | null =>
  food.source === "usda" ? repo.usdaFdcId(food.canonical) : food.source === "curated" ? curatedUsdaFdcId(food.canonical) : null;

/** The USDA entry a food of our list borrows its pieces from (`PIECE_ENTRIES`), or null. */
const piecesEntry = (food: FoodReference): number | null => (food.source === "curated" ? curatedPieceFdcId(food.canonical) : null);

/** Every food's measures (`measures.ts`), `[i]` for `foods[i]`, with ONE read of
 *  the USDA measures they share. */
async function measuresOf(deps: Pick<NutritionDeps, "sql">, foods: readonly FoodReference[]): Promise<FoodMeasure[][]> {
  const entries = foods.map(measuresEntry);
  const borrowed = foods.map(piecesEntry);
  const portions = await repo.usdaPortionsFor(deps.sql, [...entries, ...borrowed].filter((id): id is number => id !== null));
  const of = (entry: number | null): readonly UsdaPortion[] => (entry === null ? [] : (portions.get(entry) ?? []));
  return foods.map((food, at) => {
    const pieces = of(borrowed[at] ?? null);
    return foodMeasures({ ...servingOfFood(food), portions: of(entries[at] ?? null), ...(pieces.length === 0 ? {} : { pieces }), pack: food.pack });
  });
}

/** A food's serving as its measures read it: a USDA table food's serving is one of
 *  its own USDA measures, and a scan's estimate is served by the grams the photo
 *  saw, which no measure names — neither is a measure of its own (`MeasureSource`). */
const servingOfFood = (food: FoodReference): { serving: number; unit: string; ownServing: boolean } =>
  ({ serving: food.serving, unit: food.unit, ownServing: (food.source !== "usda" || isPackagedCanonical(food.canonical)) && food.source !== "estimate" });

/** The search box's foods, each with its measures and the one it starts at. */
async function withMeasures(deps: NutritionDeps, foods: readonly FoodReference[]): Promise<FoodSearchItem[]> {
  const measures = await measuresOf(deps, foods);
  return foods.map((food, at) => {
    const own = measures[at] ?? foodMeasures({ ...servingOfFood(food), portions: [], pack: food.pack });
    const startsAt = startingMeasure(servingOfFood(food), own);
    const start = own.find((m) => m.id === startsAt.measure) ?? GRAM;
    return {
      ...asReference(food),
      ...(food.packaged === undefined ? {} : { packaged: food.packaged }),
      measures: own,
      startsAt,
      // The grams a save of that amount weighs, priced as a save prices them (`nutritionItem`).
      startsKcal: Math.max(0, Math.round((food.kcal * measureGrams(start, startsAt.amount)) / 100)),
    };
  });
}

/** Each food with its ten further figures per 100 g (ROADMAP 34a), with ONE read
 *  of the USDA entries they share. A USDA table food reads its own row; one of our
 *  list reads the entry it cites; a CoFID food, which cites none, has the list's
 *  fibre and nothing else; a packaged product keeps what the lists hold of
 *  its label; a scan's estimate has none. Whatever a kept draft says a table
 *  food's figures are is never used: they are read here. */
async function withMore<T extends FoodReference>(deps: Pick<NutritionDeps, "sql">, foods: readonly T[]): Promise<T[]> {
  const entries = foods.map(measuresEntry);
  const rows = await repo.usdaMoreFor(deps.sql, entries.filter((id): id is number => id !== null));
  return foods.map((food, at) => {
    if (food.source === "openfoodfacts" || isPackagedCanonical(food.canonical)) return food;
    if (food.source === "estimate") return { ...food, more: MORE_NOT_KNOWN };
    const entry = entries[at] ?? null;
    const row = (entry === null ? undefined : rows.get(entry)) ?? MORE_NOT_KNOWN;
    return { ...food, more: { ...row, fiberG: row.fiberG ?? (food.source === "curated" ? food.fiberG : null) } };
  });
}

/** Every chosen item's food's measures, `[i]` for `foods[i]`, with ONE read of the
 *  USDA measures they share, and none where every item is sent by the gram: the
 *  review of PR #76 (L4) found a read per item, one after another, on every
 *  preview of a photo sheet, whose rows all go by measure. */
async function measuresForChosen(
  deps: Pick<NutritionDeps, "sql">,
  chosen: readonly ChosenItem[],
  foods: readonly FoodReference[],
): Promise<FoodMeasure[][]> {
  if (chosen.every((item) => "grams" in item)) return foods.map(() => []);
  return await measuresOf(deps, foods);
}

/** Each chosen item beside its food and that food's measures, in order. */
const withFoods = <T>(chosen: readonly ChosenItem[], foods: readonly T[], measures: readonly FoodMeasure[][]): { chosen: ChosenItem; food: T; measures: readonly FoodMeasure[] }[] =>
  chosen.flatMap((item, at) => {
    const food = foods[at];
    return food === undefined ? [] : [{ chosen: item, food, measures: measures[at] ?? [] }];
  });

/** What one chosen item comes to for its food, whose measures the caller has read
 *  (`measuresForChosen`): grams as sent · a saved dish of THIS person's (another's
 *  is refused, never priced) × how full, weighed by the food's own cup · one of the
 *  food's own measures × how many, looked up in the server's list for that food, so
 *  a measure the food does not have is refused and no request says what a measure
 *  weighs. The dish and the measure are kept on the item, by the name the list or
 *  the person gave them. */
async function amountOf(
  deps: NutritionDeps,
  userId: string,
  chosen: ChosenItem,
  measures: readonly FoodMeasure[],
  /** Its grams as a part of one dish the whole meal was eaten from (`sharedDishGrams`). */
  sharedGrams?: number,
): Promise<{ grams: number; dishwareRung: "user_dishware" | null; measure: LoggedMeasure | null }> {
  if ("grams" in chosen) return { grams: chosen.grams, dishwareRung: null, measure: null };
  const tooSmallOrLarge = (grams: number): boolean => grams < 1 || grams > MAX_ITEM_GRAMS;
  if ("dishwareId" in chosen) {
    // The person's own dish, or one everybody has (a cup, a mug, a bowl).
    const dish = (await repo.getDishware(deps.sql, userId, chosen.dishwareId)) ?? standardDish(chosen.dishwareId);
    if (dish === null) throw new NutritionError(400, "unknown_dishware", "Dishware not found.");
    // The meal eaten from one dish: its part, worked out with the meal's other foods.
    const share = chosen.share ?? 1;
    const grams = chosen.share !== undefined && sharedGrams !== undefined ? sharedGrams : dishwareGrams(dish.volumeMl, chosen.fillLevel * share, gramsPerMl(measures));
    // Symmetric with the grams arm's bounds (chosenItemsSchema: positive, ≤10_000):
    // a round-to-0 (tiny dish × low fill) would persist a MealItem the shared
    // contract declares impossible, and more than 10_000 would pass the cap the
    // grams arm enforces at the schema.
    if (tooSmallOrLarge(grams)) {
      throw new NutritionError(400, "portion_out_of_range", "That portion is too small or too large to log — pick a different fill or enter grams.");
    }
    return { grams, dishwareRung: "user_dishware", measure: { id: "dish", name: dish.label, amount: chosen.fillLevel, ...(chosen.share === undefined ? {} : { share }) } };
  }
  const measure = measures.find((m) => m.id === chosen.measure);
  if (measure === undefined) throw new NutritionError(400, "unknown_measure", "That measure is not one of this food's.");
  const grams = measureGrams(measure, chosen.amount);
  if (tooSmallOrLarge(grams)) {
    throw new NutritionError(400, "portion_out_of_range", "That portion is too small or too large to log — pick a different amount.");
  }
  return { grams, dishwareRung: null, measure: { id: measure.id, name: measure.name, amount: chosen.amount } };
}

/** A meal eaten from one dish (ROADMAP Stage 5 33b-i; Kd, 2026-10-30): the foods sent with a `share` of
 *  the same dish at the same fill are its parts, `share` each one's part of the meal's GRAMS. The dish
 *  holds them all, so the grams G of the meal satisfy Σ G·wᵢ ÷ dᵢ = the dish's ml × how full, wᵢ each
 *  food's part (the parts of a dish taken together as the whole) and dᵢ what a ml of it weighs. Each
 *  food keeps its proportion of the meal whatever its density, and the same dish applied again gives
 *  the same grams. Grams by place in `chosen`; a food not shared has none. */
async function sharedDishGrams(
  deps: Pick<NutritionDeps, "sql">,
  userId: string,
  chosen: readonly ChosenItem[],
  measures: readonly (readonly FoodMeasure[])[],
): Promise<Map<number, number>> {
  const groups = new Map<string, { dishwareId: string; fillLevel: number; parts: { at: number; share: number; perMl: number }[] }>();
  for (const [at, item] of chosen.entries()) {
    if (!("dishwareId" in item) || item.share === undefined) continue;
    const key = `${item.dishwareId}|${String(item.fillLevel)}`;
    const group = groups.get(key) ?? { dishwareId: item.dishwareId, fillLevel: item.fillLevel, parts: [] };
    group.parts.push({ at, share: item.share, perMl: gramsPerMl(measures[at] ?? []) });
    groups.set(key, group);
  }
  const grams = new Map<number, number>();
  for (const group of groups.values()) {
    // A dish that is not the person's nor one everybody has is refused by `amountOf`.
    const dish = (await repo.getDishware(deps.sql, userId, group.dishwareId)) ?? standardDish(group.dishwareId);
    if (dish === null) continue;
    const whole = group.parts.reduce((sum, p) => sum + p.share, 0);
    const mlPerGram = group.parts.reduce((sum, p) => sum + p.share / whole / p.perMl, 0);
    const meal = (dish.volumeMl * group.fillLevel) / mlPerGram;
    for (const part of group.parts) grams.set(part.at, Math.round((meal * part.share) / whole));
  }
  return grams;
}

/** Whether a food can be priced again on any later day: every food but a product the outside search
 *  found that our own copy of the lists does not hold, which is remembered for a day only, and a label
 *  the person has removed. Refused, the food's name where the server still knows it. */
export async function pricedForGood(deps: NutritionDeps, userId: string, canonical: string): Promise<{ ok: true } | { ok: false; name: string | null }> {
  if (canonical.toLowerCase().startsWith(LABEL_CANONICAL_PREFIX)) {
    const id = canonical.slice(LABEL_CANONICAL_PREFIX.length);
    const held = labelFoodParamSchema.safeParse({ id }).success ? await labelRepo.labelFoodById(deps.sql, userId, id) : null;
    return held === null ? { ok: false, name: null } : { ok: true };
  }
  if (!isPackagedCanonical(canonical)) return { ok: true };
  const code = packagedCode(canonical);
  const kind = code === null ? null : classifyBarcode(code);
  if (kind?.kind === "product" && (await packagedFood(deps, kind.code)) !== null) return { ok: true };
  return { ok: false, name: (await canonicalCached(deps, canonical))?.name ?? null };
}

/** What the lists hold for a code already known to be one product worldwide (`classifyBarcode`). */
async function packagedFood(deps: Pick<NutritionDeps, "sql">, code: string): Promise<PackagedFood | null> {
  const rows = await packagedRowsFor(deps.sql, code);
  return packagedFoodOf(rows.off, rows.usda);
}

/** A code from a pack (ROADMAP 33b-iii-a). A store's own code, a book's and a misread one never reach
 *  a query. Nothing leaves the server: the lists are our own copy. */
export async function barcodeLookup(deps: NutritionDeps, userId: string, raw: string): Promise<BarcodeReply> {
  const kind = classifyBarcode(raw);
  if (kind.kind === "bad") return { status: "bad_code" };
  if (kind.kind === "store_only" || kind.kind === "not_a_food") return { status: kind.kind };
  // What the person checked against this pack themselves comes before any list.
  const theirs = await labelRepo.labelFoodByCode(deps.sql, userId, kind.code);
  if (theirs !== null) return await labelReply(deps, theirs, kind.code);
  const found = await packagedFood(deps, kind.code);
  if (found === null) return { status: "not_found", code: kind.code };
  const [food] = await withMeasures(deps, [found.food]);
  if (food === undefined) throw new Error("withMeasures returns one food for each it is given");
  return { status: "found", code: kind.code, food, allergens: found.allergens, mayContain: found.mayContain, listedAsTyped: found.listedAsTyped, allergensFrom: found.allergensFrom, check: found.check };
}

async function findFood(deps: NutritionDeps, query: string, search = true, owner: string | null = null): Promise<FoodReference | null> {
  // A label_* canonical is one person's own saved label, and only ever theirs.
  if (query.toLowerCase().startsWith(LABEL_CANONICAL_PREFIX)) {
    const id = query.slice(LABEL_CANONICAL_PREFIX.length);
    if (owner === null || !labelFoodParamSchema.safeParse({ id }).success) return null;
    // A meal waiting on the phone may hold a label removed since, and is priced by it. Offered again
    // (no search, as Recent asks), a removed one is not.
    const row = search ? await labelRepo.labelFoodForMeal(deps.sql, owner, id) : await labelRepo.labelFoodById(deps.sql, owner, id);
    return row === null ? null : labelFoodReference(row);
  }
  // An est_* canonical is a scan's own estimate, and lives only in that scan's
  // draft and the meal saved from it: nothing may look one up by name, or a
  // request could price a food at figures no table and no scan gave it.
  if (query.startsWith(ESTIMATE_CANONICAL_PREFIX)) return null;
  // An own_* canonical is a person's own food (33b-i), priced by their numbers on the meal alone.
  if (query.startsWith(OWN_CANONICAL_PREFIX)) return null;
  // A usda_* canonical is one row of our own table and nothing else: it must
  // not reach findCurated's fuzzy match, and one the table does not hold must
  // not be searched for as if it were a food's NAME ("usda_sr_167512" can only
  // ever find a wrong food).
  if (USDA_CANONICAL_PREFIX.test(query)) {
    const row = await repo.usdaFoodByCanonical(deps.sql, query);
    return row === null ? null : asUsdaReference(row);
  }
  // T3 (manual-off-foods): an off_* canonical must NEVER resolve through
  // findCurated's fuzzy substring match — off_banana_chips would hijack to
  // curated "banana" and save macros different from what search displayed.
  // Nor through a search: a search for the slug itself can find nothing but
  // another product (the review of PR #83, L1).
  // Our own copy of the lists first (33b-iii-a): a product stays found after its day, and the price is
  // the same however it was reached. Under the name it was asked by, which a saved meal keeps.
  if (isPackagedCanonical(query)) {
    const code = packagedCode(query);
    const kind = code === null ? null : classifyBarcode(code);
    const held = kind?.kind === "product" ? await packagedFood(deps, kind.code) : null;
    if (held !== null) return { ...held.food, canonical: query, packaged: { check: held.check, allergens: held.allergens, mayContain: held.mayContain, listedAsTyped: held.listedAsTyped, allergensFrom: held.allergensFrom } };
    return query.startsWith("off_") ? await canonicalCached(deps, query) : null;
  }
  const local = findCurated(query);
  if (local !== null) return local;
  // Canonical-keyed cache (foods a search already returned — the manual-log
  // path); full-text search is the last resort.
  const remembered = await canonicalCached(deps, query);
  if (remembered !== null) return remembered;
  if (!search) return null;
  return await soundProduct(deps, query);
}

/** How many of a search's products a name alone may look through: a blank row must not hide a sound one. */
const SOUND_PRODUCT_LOOKS = 5;

/** The first of a name's products that may be taken with nobody choosing it. */
async function soundProduct(deps: NutritionDeps, name: string): Promise<FoodReference | null> {
  for (const product of await cachedExternal(deps, name, SOUND_PRODUCT_LOOKS)) {
    const taken = takenByName(product, name);
    if (taken !== null) return taken;
  }
  return null;
}

/** A packaged product taken with nobody choosing it, by a name alone: only where its name holds every word
 *  (the top product for other words is another food: "mystery sauce" finds one named "Mystery"), and
 *  never one whose numbers want checking, as nobody is shown why. */
const takenByName = (product: FoodReference, name: string): FoodReference | null =>
  (product.packaged === undefined || product.packaged.check === "fine") && holdsEveryWord(product.name, name) ? product : null;

/** Where a scanned food's numbers come from (`scanMatch.ts`): our list by whole
 *  words; the USDA table; a packaged product (§3.5) only where the product's name
 *  holds every word of the hint — the search's top product for other words is
 *  another food ("mystery sauce" finds one named "Mystery"). */
const scanLookups = (deps: NutritionDeps): ScanLookups => ({
  ourList: (hint) => {
    const food = findCurated(hint);
    return food === null ? null : asReference(food);
  },
  ourListVersions: (name) => findCuratedVersions(name).map((food) => ({ food: asReference(food), diet: food.diet })),
  usda: async (hint, seen) => {
    const found = await repo.usdaFoodForScan(deps.sql, hint, seen);
    return found === null ? null : { food: asUsdaReference(found.food), byEveryWord: found.match === "words" };
  },
  packaged: async (hint) => await soundProduct(deps, hint),
});

// ── Stage-3 arithmetic + §3.3 display standard ───────────────────────────────

const round1 = (v: number): number => Math.round(v * 10) / 10;

function nutritionItem(
  food: FoodReference,
  gramsPoint: number,
  gramsRange: [number, number],
  portionSource: "user_dishware" | "regional_prior" | "default",
  measure: LoggedMeasure | null = null,
): MealItem {
  const scale = gramsPoint / 100;
  // Held to what any food holds, for the price and for `per100g`: a product remembered from before the
  // list held it (`canonicalCached` keeps one a day) still prices, and its meal can be read (the food hunt's A4).
  const kcal = Math.min(MOST_KCAL_PER_100G, food.kcal);
  // Kd DEVIATION ruling 2026-07-16 (supersedes §3.3's round-to-10 display
  // standard): kcal are exact integers — 2 apples read 187, not 190. The
  // point still lives INSIDE its own range (T3 P2.6a finding 1); with whole-
  // kcal rounding the clamp is only reachable on adversarial float edges.
  const kcalLow = Math.max(0, Math.round((kcal * gramsRange[0]) / 100));
  const kcalHigh = Math.max(0, Math.round((kcal * gramsRange[1]) / 100));
  const kcalPoint = Math.min(Math.max(Math.round(kcal * scale), kcalLow), kcalHigh);
  return {
    name: food.name,
    canonical: food.canonical,
    gramsPoint,
    gramsRange,
    portionSource,
    nutritionSource: food.source,
    kcalPoint,
    kcalLow,
    kcalHigh,
    proteinG: round1(food.proteinG * scale),
    carbsG: round1(food.carbsG * scale),
    fatG: round1(food.fatG * scale),
    // An estimate has no table to be priced again from, so its item carries its
    // figures, and the saved meal can change its grams later (patchMeal).
    // So does a packaged product: its list changes nightly, and a later change of amount must not
    // re-price what was eaten, or fail if the product has left the list.
    ...(food.source === "estimate" || food.source === "label" || isPackagedCanonical(food.canonical) ? { per100g: { kcal, proteinG: food.proteinG, carbsG: food.carbsG, fatG: food.fatG } } : {}),
    // A packaged product's or a label's ten further figures per 100 g as well, so a later change of amount
    // is priced from them and never from `more`'s rounded ones: 2 g then 200 g kept no salt (the hunt's D3).
    ...((food.source === "label" || isPackagedCanonical(food.canonical)) && food.more !== undefined ? { more100: food.more } : {}),
    ...(measure === null ? {} : { measure }),
    more: moreForGrams(food.more ?? MORE_NOT_KNOWN, gramsPoint),
  };
}

/** An item with what the photo saw it as, where it has that (`seenNameOf`). */
const withSeenAs = (item: MealItem, seenAs: string | undefined): MealItem => (seenAs === undefined ? item : { ...item, seenAs });

/** Foods each once, in their first order. */
const uniqueFoods = (foods: readonly FoodReference[]): FoodReference[] =>
  foods.filter((food, at) => foods.findIndex((f) => f.canonical === food.canonical) === at);

const asMeal = (r: repo.MealRow): Meal => ({
  id: r.id,
  takenAt: r.takenAt.toISOString(),
  mealType: r.mealType,
  mealName: r.mealName,
  items: r.items,
  totals: {
    kcalPoint: r.kcalPoint,
    kcalLow: r.kcalLow,
    kcalHigh: r.kcalHigh,
    proteinG: r.proteinG,
    carbsG: r.carbsG,
    fatG: r.fatG,
  },
  confirmed: r.confirmed,
  origin: r.origin,
  portionSource:
    r.portionSource === "legacy"
      ? "legacy"
      : r.portionSource === "default"
        ? "default"
        : r.portionSource === "regional_prior"
          ? "regional_prior"
          : "user_dishware",
  nutritionSources: r.nutritionSources,
  calcVersion: r.calcVersion,
  itemsVersion: itemsVersion(r.items),
});

export const totals = (items: readonly MealItem[]) => ({
  kcalPoint: items.reduce((n, i) => n + i.kcalPoint, 0),
  kcalLow: items.reduce((n, i) => n + i.kcalLow, 0),
  kcalHigh: items.reduce((n, i) => n + i.kcalHigh, 0),
  proteinG: round1(items.reduce((n, i) => n + i.proteinG, 0)),
  carbsG: round1(items.reduce((n, i) => n + i.carbsG, 0)),
  fatG: round1(items.reduce((n, i) => n + i.fatG, 0)),
});

/** The person's pick of daily numbers as the app applies it: their own numbers only while they have
 *  KWAZO Pro's features (ROADMAP 21e-iii); without them, the app's plan, their own numbers kept for
 *  the day they pay. Every reader of the rings' numbers reads the pick here. */
async function ringPickOf(sql: repo.SqlOrTx, userId: string): Promise<Awaited<ReturnType<typeof repo.getRingTargets>>> {
  const [pick, pro] = await Promise.all([repo.getRingTargets(sql, userId), proFeaturesOf(sql, userId)]);
  return pro ? pick : { source: "app", own: pick.own };
}

/** Daily calorie + macro targets for the signed-in user (R3.1: derived
 *  server-side from stored profile data, never from anything the client sends).
 *  Returns targets OR the list of details still missing — never a default. */
export async function getTargets(deps: { sql: repo.SqlOrTx }, userId: string): Promise<NutritionTargetsResponse> {
  // The rings' numbers ARE the plan's (ROADMAP 4a-iii), unless the person has
  // picked their own (7a-iv-e). No time zone is sent: it only dates the finish,
  // which the rings do not show, so the stored zone serves. targetsFromPlan
  // parses through the shared contract, so the null-exactly-when-missing
  // refine() — and the source-matches-the-numbers one — hold for every caller.
  const [{ plan: planResult, noCutReasons }, pick] = await Promise.all([
    getUserPlanAndCutRules(deps.sql, userId, null),
    ringPickOf(deps.sql, userId),
  ]);
  return targetsFromPlan(planResult, pick, noCutReasons);
}

/** A meal logged draws other ideas: "what to eat next" should not offer what was just eaten. */
export const ideasSeed = (userId: string, mealsLogged: number): string => `${userId}:${String(mealsLogged)}`;

/** Meal ideas for what is left of the person's day (ROADMAP 34d-i), from their
 *  own diet, meals a day, the rings' calories and what they have logged today.
 *  The calories are the rings' own, so the rules that hold a cut hold here. */
export async function getMealIdeas(deps: Pick<NutritionDeps, "sql">, userId: string, now: Date = new Date()): Promise<MealIdeasResponse> {
  const [answers, read, ctx] = await Promise.all([
    getUserFoodAnswers(deps.sql, userId),
    getUserPlanAndCutRules(deps.sql, userId, null),
    getUserSyncContext(deps.sql, userId),
  ]);
  const { targets } = targetsFromPlan(read.plan, await ringPickOf(deps.sql, userId), read.noCutReasons);
  const { diet, mealsPerDay } = answers;
  if (diet === null || mealsPerDay === null) {
    return mealIdeasResponseSchema.parse({
      status: "needs_answers",
      missing: [...(diet === null ? ["diet"] : []), ...(mealsPerDay === null ? ["mealsPerDay"] : [])],
    });
  }
  if (targets === null) return { status: "needs_plan" };
  const timeZone = safeTimeZone(ctx.timezone);
  const day = dayInTz(now, timeZone);
  const [eaten, afterWorkout] = await Promise.all([
    repo.dayEaten(deps.sql, userId, timeZone, day, LEAST_MEAL_KCAL),
    repo.workoutEndedSince(deps.sql, userId, new Date(now.getTime() - AFTER_WORKOUT_MS), now),
  ]);
  const weightKg = read.answers.weightKg ?? null;
  const { kcalLeft, meals } = suggestMeals({
    seed: ideasSeed(userId, eaten.meals), day, diet, mealsPerDay, kcalTarget: targets.kcal, kcalEaten: eaten.kcal, mealsLogged: eaten.meals,
    hour: hourInTz(now, timeZone), afterWorkout, region: regionOf(ctx.timezone),
    ...(weightKg === null ? {} : { protein: { weightKg, dayTargetG: targets.proteinG, eatenG: eaten.proteinG } }),
  });
  return mealIdeasResponseSchema.parse({
    status: "ok", day, kcalLeft, meals, caution: FOOD_ALLERGY_CAUTION,
    labelCaution: diet === "non_vegetarian" ? null : DIET_LABEL_CAUTION,
  });
}

/** What to eat after one of the person's own workouts (ROADMAP 34d-ii), from the
 *  same rule and the same foods as the day's ideas. A workout of the person's
 *  own today is sized to what today has left; an earlier day's to a usual meal.
 *
 *  No diet answer reads as the strictest diet, so every idea is one anybody can
 *  eat (RULINGS 2026-07-15: a guessed "non-vegetarian" would put meat in front
 *  of a vegetarian). No meals answer reads as three: it sizes a meal and picks
 *  no food. No calorie number yet sizes the ideas by what the workout burned. */
export async function getAfterWorkoutIdeas(
  deps: Pick<NutritionDeps, "sql">,
  userId: string,
  workout: { id: string; startedAt: Date; kcalBurned: number | null },
  now: Date = new Date(),
): Promise<{ ideas: AfterWorkoutIdea[]; labelCaution: typeof DIET_LABEL_CAUTION | null }> {
  const [answers, read, ctx] = await Promise.all([
    getUserFoodAnswers(deps.sql, userId),
    getUserPlanAndCutRules(deps.sql, userId, null),
    getUserSyncContext(deps.sql, userId),
  ]);
  const { targets } = targetsFromPlan(read.plan, await ringPickOf(deps.sql, userId), read.noCutReasons);
  const diet = answers.diet ?? "vegan";
  const timeZone = safeTimeZone(ctx.timezone);
  const today = dayInTz(now, timeZone);
  let day: DayNumbers | null = null;
  if (targets !== null) {
    const eaten = dayInTz(workout.startedAt, timeZone) === today
      ? await repo.dayEaten(deps.sql, userId, timeZone, today, LEAST_MEAL_KCAL)
      : { kcal: 0, meals: 0 };
    day = { mealsPerDay: answers.mealsPerDay ?? 3, kcalTarget: targets.kcal, kcalEaten: eaten.kcal, mealsLogged: eaten.meals };
  }
  return {
    ideas: suggestAfterWorkout({ seed: `${userId}|${workout.id}`, diet, kcalBurned: workout.kcalBurned, day, weightKg: read.answers.weightKg ?? null, region: regionOf(ctx.timezone) }),
    labelCaution: diet === "non_vegetarian" ? null : DIET_LABEL_CAUTION,
  };
}

/** The rings' answer for a plan the caller has already read (goals read it once for the
 *  rings' numbers and for their own rules). The same resolution as `getTargets`. */
export async function targetsForPlan(
  deps: Pick<NutritionDeps, "sql">,
  userId: string,
  read: { plan: PlanResponse; noCutReasons: readonly NoDeficitReason[] },
): Promise<NutritionTargetsResponse> {
  return targetsFromPlan(read.plan, await ringPickOf(deps.sql, userId), read.noCutReasons);
}

/** The switch over the rings, saved (ROADMAP 7a-iv-e): the app's plan, or the
 *  person's own four numbers. The health rules are the SERVER's (R3.1) — typed
 *  calories below the app's floor, or below what keeps the weight for a plan
 *  that holds no cut, are refused here with the number in the message, and the
 *  same rule runs again on every read (targets.ts, `ownTargetsHeld`). The reply
 *  is the rings' whole answer, so the screen never has to guess what was
 *  stored. */
export async function putTargets(
  deps: NutritionDeps,
  userId: string,
  body: PutNutritionTargetsRequest,
): Promise<NutritionTargetsResponse> {
  // One's own numbers are KWAZO Pro's (ROADMAP 21e-iii); going back to the app's plan is for everybody.
  if (body.source === "own" && !(await proFeaturesOf(deps.sql, userId))) throw new NutritionError(403, PRO_ONLY.error, PRO_ONLY.message);
  const { plan: planResult, noCutReasons } = await getUserPlanAndCutRules(deps.sql, userId, null);
  const own =
    body.source === "own"
      ? { kcal: body.kcal, proteinG: body.proteinG, carbsG: body.carbsG, fatG: body.fatG }
      : null;
  if (own !== null) {
    const held = ownTargetsHeld(own, planResult.plan, noCutReasons);
    if (held !== null) {
      const refusal = ownRefusal(held);
      throw new NutritionError(400, refusal.code, refusal.message);
    }
  }
  const pick = await repo.putRingTargets(deps.sql, userId, body.source, own);
  const answer = targetsFromPlan(planResult, pick, noCutReasons);
  await keepTargetsOn(deps, userId, null);
  return answer;
}

const dayTargetsOf = (t: NutritionTargetsResponse["targets"]): FoodDayTargets | null =>
  t === null ? null : { kcal: t.kcal, proteinG: t.proteinG, carbsG: t.carbsG, fatG: t.fatG };

/** Keep today's targets for "Your week in food" (ROADMAP 34f-i): a later day reads
 *  the day against them. `takenAt` null keeps them whatever was logged; a meal of
 *  another day keeps nothing, as that day's targets are not known now.
 *
 *  It runs after the meal or the numbers are saved, so it never fails them: a keep
 *  that fails is logged, and that day is read against today's targets later.
 *
 *  The targets are read and kept under one lock for the person, so two keeps at once
 *  (a meal and a weigh-in sent together) never leave the older reading kept: each save
 *  commits before its keep takes the lock, so the last keep to take it reads the newest. */
async function keepTargetsOn(
  deps: Pick<NutritionDeps, "sql" | "log">,
  userId: string,
  takenAt: Date | null,
  now: Date = new Date(),
): Promise<void> {
  try {
    await deps.sql.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`food_day_targets:${userId}`}, 0))`;
      const timeZone = safeTimeZone((await getUserSyncContext(tx, userId)).timezone);
      const today = dayInTz(now, timeZone);
      if (takenAt !== null && dayInTz(takenAt, timeZone) !== today) return;
      const targets = dayTargetsOf((await getTargets({ sql: tx }, userId)).targets);
      if (targets === null) return;
      await repo.keepDayTargets(tx, userId, today, targets);
    });
  } catch (err) {
    deps.log.error({ event: "nutrition.day_targets_not_kept", userId, err }, "a day's targets could not be kept");
  }
}

/** Keep today's targets again after a save that can change them: a weigh-in, a setup or plan answer,
 *  the health questions (the food hunt's D4). Without it a day keeps the morning's targets, kept with its
 *  first meal, and Week judges it by them after midnight. Never fails the save it follows. */
export async function keepTodaysTargetsAfterChange(deps: Pick<NutritionDeps, "sql" | "log">, userId: string): Promise<void> {
  await keepTargetsOn(deps, userId, null);
}

/** Keep today's targets once a meal of today is saved or changed. */
async function keepTodaysTargets(deps: Pick<NutritionDeps, "sql" | "log">, userId: string, takenAt: Date): Promise<void> {
  await keepTargetsOn(deps, userId, takenAt);
}

/** Your week in food (ROADMAP 34f-i): the last 7 or 30 days of the person's own
 *  meals, each against its day's targets, and the facts under them. A plan that reads back fewer days than were asked
 *  (`limitedToDays`, 21e-iv-a: the free plan's 7) answers with its last 7: a day it does not read is never drawn as a
 *  day with no meals. Null: every day (the badges' own count). */
export async function getFoodWeek(
  deps: Pick<NutritionDeps, "sql">,
  userId: string,
  asked: 7 | 30,
  limitedToDays: number | null,
  now: Date = new Date(),
): Promise<FoodWeekResponse> {
  // The answer has two spans, 7 and 30 (its schema), so 7 is the only shorter one: a plan of 8 to 29 days asking for 30
  // is answered with 7 too, never with days it does not read drawn as days without meals (21e-iv-a review, L3).
  const span = limitedToDays !== null && limitedToDays < asked ? 7 : asked;
  const [{ targets }, ctx] = await Promise.all([getTargets(deps, userId), getUserSyncContext(deps.sql, userId)]);
  const timeZone = safeTimeZone(ctx.timezone);
  const today = dayInTz(now, timeZone);
  const days = spanDays(today, span);
  // Never a meal from before the plan's days, whatever the span (a plan of fewer than 7).
  const first = days[0] ?? today;
  const floorDay = limitedToDays === null ? undefined : spanDays(today, Math.max(limitedToDays, 1))[0];
  const from = floorDay !== undefined && floorDay > first ? floorDay : first;
  const [logged, kept] = await Promise.all([
    repo.foodDays(deps.sql, userId, timeZone, from, today),
    repo.keptDayTargets(deps.sql, userId, from, today),
  ]);
  return foodWeek({
    span,
    today,
    logged,
    kept,
    current: dayTargetsOf(targets),
  });
}

/** The days the person ever reached their protein target, for the Protein Target badge (45a). */
export async function proteinDaysHit(deps: Pick<NutritionDeps, "sql">, userId: string, now: Date): Promise<number> {
  const [{ targets }, ctx] = await Promise.all([getTargets(deps, userId), getUserSyncContext(deps.sql, userId)]);
  const timeZone = safeTimeZone(ctx.timezone);
  const today = dayInTz(now, timeZone);
  const [logged, kept] = await Promise.all([repo.proteinByDay(deps.sql, userId, timeZone), repo.keptDayTargets(deps.sql, userId, "2000-01-01", today)]);
  return daysOnProtein(logged, kept, dayTargetsOf(targets), today);
}

/** A calorie figure as the screen beside it prints one ("1,200"), so a refusal
 *  and the hold line near it never write the same number two ways. */
const kcalFigure = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

/** A refused typed number, in the words the person reads. Every branch names
 *  the number that binds, so nobody is told "no" without being told what would
 *  be a yes. */
function ownRefusal(held: OwnTargetsHeld): { code: string; message: string } {
  switch (held.code) {
    case "plan_incomplete":
      return {
        code: "own_targets_plan_incomplete",
        message: "Answer the setup questions first — your own numbers are checked against your plan.",
      };
    case "below_floor":
      return {
        code: "own_targets_below_floor",
        message: `Daily calories cannot go below ${kcalFigure.format(held.floorKcal)} kcal.`,
      };
    case "no_cut_below_maintenance":
      return {
        code: "own_targets_below_maintenance",
        message: `Your plan holds no calorie cut, so daily calories cannot go below ${kcalFigure.format(held.maintenanceKcal)} kcal — what keeps your weight.`,
      };
  }
}

/** Shared badge hook: failure degrades with a warn — a meal save must never
 *  break on gamification (event name + id only, R3.10).
 *  `removed`: the meal was deleted, or stood at another time before, which takes something back only on another day. */
async function awardMealBadges(deps: NutritionDeps, userId: string, removed: boolean | { from: Date; to: Date } = false): Promise<void> {
  const award = async (): Promise<void> => {
    const { timezone } = await getUserSyncContext(deps.sql, userId);
    const zone = safeTimeZone(timezone);
    await onMealLogged({ sql: deps.sql }, userId, timezone, { removed: typeof removed === "boolean" ? removed : dayInTz(removed.from, zone) !== dayInTz(removed.to, zone) });
  };
  await award().catch((err: unknown) => {
    deps.log.warn(
      { event: "gamification.meal_award_failed", userId, errName: err instanceof Error ? err.name : typeof err },
      "meal badge evaluation failed",
    );
  });
}

// ── Stage 1+2: analyze ───────────────────────────────────────────────────────

/** The photo sheet for what the model saw, once each food is priced (`prices[i]`
 *  is `evidence.items[i]`'s): every food on it, by a table or by its estimate
 *  (ROADMAP 7a-iii-b), each with its own measures (`measuresFor`) and where its row
 *  starts (`scanStart`, ROADMAP 7a-iv-b) — the same for every food, whichever table
 *  prices it; the foods and portions the draft keeps for the confirm; and what
 *  stays out of the total. Pure, so the plates can be run through it
 *  (test/fixtures/plates).
 *
 *  Honest unknown (§3.5): what the model could not identify, and a food nothing
 *  prices that the model gave no usable number for, stay out of the totals and
 *  are named once each rather than dropped without a word. A name that says there
 *  is none (blank, "none", "N/A", "unknown") is never shown: an item's reads as
 *  its hint. */
export function scanSheet(
  evidence: VisionEvidence,
  prices: readonly ScanPrice[],
  measuresFor: (food: FoodReference) => readonly FoodMeasure[],
  closeFor: (at: number) => readonly FoodSearchItem[] = () => [],
): { foods: FoodReference[]; draftItems: Draft["items"]; items: MealPhotoItem[]; unknownItems: string[] } {
  const foods: FoodReference[] = [];
  const draftItems: Draft["items"] = [];
  const items: MealPhotoItem[] = [];
  const unknownItems: string[] = [];
  const nameUnknown = (label: string): void => {
    const shown = label.replaceAll(/[_\s]+/g, " ").trim().slice(0, 200);
    if (!isNoValueWord(shown) && !unknownItems.some((u) => u.toLowerCase() === shown.toLowerCase())) unknownItems.push(shown);
  };
  for (const label of evidence.unknown_items) nameUnknown(label);
  const taken = new Set<string>();
  for (const [at, item] of evidence.items.entries()) {
    const price = prices[at];
    if (price === undefined || price.kind === "none") {
      nameUnknown(shownFoodName(item));
      continue;
    }
    const food = price.kind === "estimate" ? estimateFood(shownFoodName(item), price.per100g, price.grams, taken) : price.food;
    // Its measures: an estimate has only grams and ounces. A saved dish is never
    // one of them here — a dish is picked by the person, never for them (RULINGS
    // 2026-07-18).
    const measures = [...measuresFor(food)];
    const start = scanStart(servingOfFood(food), measures, item.count, price.kind === "estimate" ? price.grams : item.grams);
    const grams: [number, number] = [start.grams, start.grams];
    taken.add(food.canonical);
    foods.push(food);
    const seenAs = seenNameOf(item, food);
    draftItems.push({ canonical: food.canonical, gramsPoint: start.grams, gramsRange: grams, portionSource: "default", ...(seenAs === undefined ? {} : { seenAs }) });
    items.push({
      ...nutritionItem(food, start.grams, grams, "default"),
      ...(seenAs === undefined ? {} : { seenAs }),
      measures,
      startsAt: { measure: start.measure, amount: start.amount },
      portionEstimated: start.estimated,
      closeFoods: closeFor(at).filter((close) => close.canonical !== food.canonical),
    });
  }
  return { foods, draftItems, items, unknownItems };
}

/** Every priced food's measures, with ONE read of the USDA measures they share:
 *  a table food's are its own (`measuresOf`), and an estimate's, which no table
 *  holds, only grams and ounces. */
async function scanMeasures(deps: NutritionDeps, prices: readonly ScanPrice[]): Promise<(food: FoodReference) => readonly FoodMeasure[]> {
  const tableFoods = prices.flatMap((price) => (price.kind === "table" ? [price.food] : []));
  const measures = await measuresOf(deps, tableFoods);
  const byCanonical = new Map(tableFoods.map((food, at) => [food.canonical, measures[at] ?? []]));
  return (food) => byCanonical.get(food.canonical) ?? foodMeasures({ ...servingOfFood(food), portions: [], pack: food.pack });
}

export interface ScanDraftResponse {
  scanToken: string;
  mealName: string;
  items: MealPhotoItem[];
  unknownItems: string[];
  photoQuality: "good";
  totals: ReturnType<typeof totals>;
  confirmed: false;
}

export async function analyzePhoto(
  deps: NutritionDeps,
  userId: string,
  imageBase64: string,
  mimeType: string,
  paidWith: ScanPaidWith,
  requestId: string,
): Promise<ScanDraftResponse> {
  if (deps.vision === null) {
    throw new NutritionError(503, "nutrition_unavailable", SCAN_UNAVAILABLE);
  }
  try {
    await requireAgreed(deps, userId, paidWith);
    const draft = await readMealPhoto(deps, deps.vision, userId, imageBase64, mimeType, "retake" in paidWith, requestId);
    await scannerAnswered(deps, userId);
    return draft;
  } catch (err) {
    // A photo that asks for a retake is answered as it is, and so is a store
    // that cannot be reached (its typed 503), where nothing could be given back.
    if (err instanceof NutritionError) throw err;
    throw await scanFailed(deps, userId, paidWith, requestId, err);
  }
}

/** A scan that fails for anything but the photo — the provider down or refusing
 *  it, or a fault anywhere in reading and resolving it — costs the person nothing
 *  (Part 8 §5.3: no quota consumed on failures): what the scan took is given
 *  back, and the failure counts toward this person's pause. They are told the
 *  scanner is busy while a try soon may work (an outage, before the pause), and
 *  that it is unavailable otherwise; never that the photo was bad.
 *  A refusal goes to Sentry as well as a fault: a key OpenAI refuses or a model it
 *  no longer serves never mends by itself (the key that expired on 27 Nov 2026 was
 *  logged only, for three days). Its message is the reason alone, so one cause is
 *  one Sentry issue, sent at most once an hour; an outage mends by itself and is
 *  logged only. A pause that a refusal or a fault helped bring on is said as the
 *  scanner not working, never with a time (`scannerPause`). */
async function scanFailed(
  deps: NutritionDeps,
  userId: string,
  paidWith: ScanPaidWith,
  requestId: string,
  err: unknown,
): Promise<ScanFailedError> {
  // Anything thrown that is not a VisionProviderError is a fault in our own code or stores.
  const kind = err instanceof VisionProviderError ? err.kind : "fault";
  const failure = {
    event: "nutrition.scan_failed",
    userId,
    model: deps.visionModel,
    kind,
    reason: err instanceof VisionProviderError ? err.message : err instanceof Error ? err.name : typeof err,
    requestId,
  };
  if (kind === "fault") {
    deps.log.error({ ...failure, err }, "meal scanner fault");
    deps.reportError(err, requestId);
  } else {
    deps.log.error(failure, kind === "unavailable" ? "meal scanner unavailable" : "meal scanner request refused");
    // Redis down sends it anyway: a report too many is better than a dead key nobody hears of.
    if (kind === "refused" && (await deps.redis.setNx(refusalReportedKey(failure.reason), REFUSAL_REPORT_SECONDS, "1")) !== false) {
      deps.reportError(new Error(`meal scanner refused: ${failure.reason}`), requestId);
    }
  }
  if (kind !== "unavailable") await deps.redis.setex(scannerRefusedKey(userId), SCANNER_PAUSE_SECONDS, "1");
  const retakeToken = await giveBack(deps, userId, paidWith);
  const failures = await deps.redis.incrWithTtl(scannerFailuresKey(userId), SCANNER_PAUSE_SECONDS);
  return kind === "unavailable" && failures !== null && failures < MAX_SCANNER_FAILURES
    ? new ScanFailedError(retakeToken, SCAN_BUSY, 503, "scanner_unavailable")
    : new ScanFailedError(retakeToken, SCAN_UNAVAILABLE, 503, "nutrition_unavailable");
}

// ── A pack's label (ROADMAP Stage 5 33b-iii-c) ───────────────────────────────

export const LABEL_CANONICAL_PREFIX = "label_";
/** A label's protein, carbs and fat can come to a little over 100 g in 100 g, from rounding a small serving. */
const LABEL_MOST_GRAMS_PER_100 = 110;

function labelFoodReference(row: labelRepo.LabelFoodRow): FoodReference {
  return {
    // Held to what any food holds; the label as kept is not changed (A4).
    canonical: `${LABEL_CANONICAL_PREFIX}${row.id}`, name: row.name, kcal: Math.min(MOST_KCAL_PER_100G, row.kcal), proteinG: row.protein_g, carbsG: row.carbs_g, fatG: row.fat_g,
    fiberG: null, serving: row.serving_amount ?? 100, unit: row.unit, source: "label", more: MORE_NOT_KNOWN,
  };
}

async function labelReply(deps: NutritionDeps, row: labelRepo.LabelFoodRow, code: string | null): Promise<Extract<BarcodeReply, { status: "found" }>> {
  const [food] = await withMeasures(deps, [labelFoodReference(row)]);
  if (food === undefined) throw new Error("withMeasures returns one food for each it is given");
  return labelReplyOf(row, food, code);
}

function labelReplyOf(row: labelRepo.LabelFoodRow, food: FoodSearchItem, code: string | null): Extract<BarcodeReply, { status: "found" }> {
  return {
    status: "found", code: code ?? "", food, allergens: row.contains, mayContain: row.may_contain, listedAsTyped: [], allergensFrom: null,
    check: numbersFit(row.kcal, row.protein_g, row.carbs_g, row.fat_g, null) ? "fine" : "doesnt_add_up", labelId: row.id, labelSeen: row.seen,
  };
}

/** A label read: nothing is kept until the person has checked it and saved. A photo with no table in
 *  it, or one nothing usable can be read from, is a free retake, as a meal photo with no food is. */
export async function readLabel(deps: NutritionDeps, userId: string, imageBase64: string, mimeType: string, paidWith: ScanPaidWith, requestId: string): Promise<LabelDraft> {
  if (deps.labels === null) throw new NutritionError(503, "nutrition_unavailable", SCAN_UNAVAILABLE);
  const usedRetake = "retake" in paidWith;
  const askAgain = async (): Promise<ScanFailedError> =>
    new ScanFailedError(usedRetake ? null : await issueRetake(deps, userId), "Please retake the photo with the whole nutrition table in frame.");
  try {
    await requireAgreed(deps, userId, paidWith);
    let result: LabelResult;
    try {
      result = await deps.labels.read(imageBase64, mimeType);
    } catch (err) {
      if (!(err instanceof VisionProviderError) || err.kind !== "unreadable") throw err;
      if (err.usage !== undefined) await ledger(deps, userId, err.usage);
      deps.log.warn({ event: "nutrition.label_failed", userId, model: deps.visionModel, kind: err.kind, reason: err.message, requestId }, "label reply unusable");
      throw await askAgain();
    }
    await ledger(deps, userId, result);
    // A poor photo is asked for again, as a meal's is: what it gave may be misread (Part 2B §3.5).
    const readable = result.evidence.is_nutrition_label && result.evidence.photo_quality === "good";
    const panel = readable ? panelOfLabel(result.evidence) : null;
    // A good photo of a label that prints calories for "1 bar" and no grams: no light mends that, so it
    // is said, and the person is pointed at typing their own numbers. The free retake is given as for any 422.
    if (readable && labelNeedsWeight(result.evidence)) {
      throw new ScanFailedError(usedRetake ? null : await issueRetake(deps, userId), "This label gives no weight for one serving.", 422, "label_no_weight");
    }
    if (panel === null) throw await askAgain();
    await scannerAnswered(deps, userId);
    const { proteinG, carbsG, fatG } = panel;
    const scale = 100 / panel.amount;
    const part = (n: number | null): number | null => (n === null ? null : n * scale);
    const missing = proteinG === null || carbsG === null || fatG === null;
    const per100Kcal = panel.kcal * scale;
    const fits = !missing && per100Kcal <= 1000 && numbersFit(per100Kcal, part(proteinG), part(carbsG), part(fatG), null);
    return {
      name: result.evidence.name, per: panel.per, unit: panel.unit, amount: panel.amount, kcal: panel.kcal, proteinG, carbsG, fatG,
      servingAmount: panel.servingAmount === null || panel.servingAmount <= 0 ? null : panel.servingAmount,
      contains: result.evidence.contains, mayContain: result.evidence.may_contain, kcalFromKj: panel.kcalFromKj,
      check: missing ? "part_missing" : fits ? "fine" : "doesnt_add_up",
    };
  } catch (err) {
    if (err instanceof NutritionError) throw err;
    throw await scanFailed(deps, userId, paidWith, requestId, err);
  }
}

/** Keeps what the person checked, per 100 g or ml. Numbers no food can have are refused: they came
 *  from a misread or a mistyped serving, and would come back on every scan. */
export async function saveLabelFood(deps: NutritionDeps, userId: string, id: string, body: LabelFoodSave): Promise<Extract<BarcodeReply, { status: "found" }> | null> {
  const kind = body.code === null ? null : classifyBarcode(body.code);
  if (kind !== null && kind.kind !== "product") throw new NutritionError(400, "bad_code", "That barcode isn’t right.");
  const scale = 100 / body.amount;
  const [kcal, proteinG, carbsG, fatG] = [body.kcal * scale, body.proteinG * scale, body.carbsG * scale, body.fatG * scale];
  if (kcal > 1000 || proteinG + carbsG + fatG > LABEL_MOST_GRAMS_PER_100) {
    throw new NutritionError(400, "label_numbers_impossible", "These numbers are too high for that amount. Check them against the pack.");
  }
  const saved = await labelRepo.saveLabelFood(deps.sql, userId, id, {
    code: kind === null ? null : kind.code, name: body.name, unit: body.unit, kcal,
    proteinG: Math.min(100, proteinG), carbsG: Math.min(100, carbsG), fatG: Math.min(100, fatG),
    servingAmount: body.servingAmount, contains: body.contains, mayContain: body.mayContain, seen: body.seen ?? null,
  });
  if (saved === "taken") return null;
  if (saved === "other_code") throw new NutritionError(409, "label_other_barcode", "This label belongs to another barcode.");
  if (saved === "changed") throw new NutritionError(409, "label_changed", "This label was changed somewhere else. Close it and open it again.");
  if (saved === "full") throw new NutritionError(409, "label_foods_full", "You’ve saved as many labels as you can. Remove one to add another.");
  return await labelReply(deps, saved, saved.code);
}

export async function labelFoodsOf(deps: NutritionDeps, userId: string): Promise<{ items: Extract<BarcodeReply, { status: "found" }>[] }> {
  const rows = await labelRepo.labelFoodsOf(deps.sql, userId);
  // One read of the measures for the whole list, whatever its length.
  const foods = await withMeasures(deps, rows.map(labelFoodReference));
  return { items: rows.flatMap((row, at) => {
    const food = foods[at];
    return food === undefined ? [] : [labelReplyOf(row, food, row.code)];
  }) };
}

export const removeLabelFood = async (deps: NutritionDeps, userId: string, id: string): Promise<boolean> => await labelRepo.removeLabelFood(deps.sql, userId, id);

/** The foods around what the model saw (ROADMAP 33a-ii; 33b-ii): our list's foods
 *  for the model's hint and name and the search box's best three for each, and
 *  USDA's best five for each. A checked food is put against them, and "Not this?"
 *  offers them. */
async function foodsAround(deps: NutritionDeps, item: VisionEvidence["items"][number]): Promise<FoodReference[]> {
  const names = [...new Set([item.canonical_hint, shownFoodName(item)])];
  const curated = names.flatMap((name) => {
    const own = findCurated(name);
    return [...(own === null ? [] : [own]), ...searchCurated(name, 3)];
  }).map(asReference);
  const usda = (await Promise.all(names.map((name) => repo.searchUsdaFoods(deps.sql, name, 5)))).flat().map(asUsdaReference);
  return [...curated, ...usda];
}

/** Every food whose table match is not plain (`isPlainMatch`) is checked by the
 *  model in ONE question for the plate, text only, never the photo; what it
 *  answers prices each (`checkedPrice`). A check that fails leaves each of them to
 *  the model's estimate, never to the food words found: the scan still answers,
 *  and the failure is logged. An answered check is ledgered like the scan. */
async function checkMatches(
  deps: NutritionDeps,
  userId: string,
  requestId: string,
  items: VisionEvidence["items"],
  found: ScanPrice[],
  around: readonly FoodReference[][],
): Promise<ScanPrice[]> {
  if (deps.matchChecker === null) return found;
  const ourList = { ourList: (hint: string) => findCurated(hint) };
  const unclear = found.flatMap((price, at) => {
    const item = items[at];
    return price.kind === "table" && item !== undefined && !isPlainMatch(item, price.food, ourList) ? [{ at, item, food: price.food }] : [];
  });
  if (unclear.length === 0) return found;
  const close = unclear.map(({ at, food }) => closeFoodsOf(food, around[at] ?? []));
  let answer: MatchAnswer | null = null;
  try {
    answer = await deps.matchChecker.check(unclear.map(({ item }, n) => ({
      name: shownFoodName(item), hint: item.canonical_hint, grams: item.grams, kcal: item.kcal,
      entries: (close[n] ?? []).map((food) => ({ name: food.name, kcal: food.kcal })),
    })));
  } catch (err) {
    if (err instanceof VisionProviderError && err.usage !== undefined) await ledger(deps, userId, err.usage);
    const failure = { event: "nutrition.match_check_failed", userId, model: deps.visionModel, foods: unclear.length, requestId };
    if (err instanceof VisionProviderError) {
      deps.log.warn({ ...failure, kind: err.kind, reason: err.message }, "meal match check failed");
    } else {
      deps.log.error({ ...failure, kind: "fault", err }, "meal match check fault");
      deps.reportError(err, requestId);
    }
  }
  // Ledgered outside the check's try: an answer already paid for is a check that
  // answered, and a ledger that cannot be written fails the scan as the scan's own does.
  if (answer !== null) await ledger(deps, userId, answer);
  const picks = answer?.picks ?? [];
  const checked = [...found];
  for (const [n, { at, item, food }] of unclear.entries()) checked[at] = checkedPrice(item, food, close[n] ?? [], picks[n] ?? null);
  return checked;
}

/** Stages 1 and 2: the model reads the photo, and each food it names is resolved
 *  to grams. A photo that cannot be read asks for a retake; any other failure is
 *  thrown for analyzePhoto to answer. */
async function readMealPhoto(
  deps: NutritionDeps,
  vision: VisionProvider,
  userId: string,
  imageBase64: string,
  mimeType: string,
  usedRetake: boolean,
  requestId: string,
): Promise<ScanDraftResponse> {
  let result: VisionResult;
  try {
    result = await vision.analyze(imageBase64, mimeType);
  } catch (err) {
    if (!(err instanceof VisionProviderError) || err.kind !== "unreadable") throw err;
    // The model answered, and its answer cannot be used. Money was spent, so it
    // is ledgered (only the model's answer carries usage: no completion, no
    // ledger row — ruled, DECISIONS), and the photo is asked for again.
    if (err.usage !== undefined) await ledger(deps, userId, err.usage);
    deps.log.warn(
      { event: "nutrition.scan_failed", userId, model: deps.visionModel, kind: err.kind, reason: err.message, requestId },
      "meal scanner reply unusable",
    );
    const rt = usedRetake ? null : await issueRetake(deps, userId);
    throw new ScanFailedError(rt, "We could not read that photo. Please retake it with the full plate in frame.");
  }

  await ledger(deps, userId, result);
  // A reply that identifies no food is a poor photo, whatever it calls itself:
  // a free retake, never a charged draft with nothing on it.
  const askAgain = async (): Promise<ScanFailedError> =>
    new ScanFailedError(usedRetake ? null : await issueRetake(deps, userId), "Please retake the photo in better light with the full plate visible.");
  if (result.evidence.photo_quality === "poor" || result.evidence.items.length === 0) throw await askAgain();

  // Stage 2: price each identified food, then start its row at one of its own
  // measures. Each food is priced on its own, so they are asked together: a plate
  // of unlisted foods waits for its slowest packaged-product search, not their sum.
  const lookups = scanLookups(deps);
  const [wordsFound, around] = await Promise.all([
    Promise.all(result.evidence.items.map((evidence) => priceScannedFood(evidence, lookups))),
    Promise.all(result.evidence.items.map((evidence) => foodsAround(deps, evidence))),
  ]);
  const found = await checkMatches(deps, userId, requestId, result.evidence.items, wordsFound, around);
  const tableFoods = await withMore(deps, found.flatMap((price) => (price.kind === "table" ? [price.food] : [])));
  let nextTableFood = 0;
  const prices = found.map((price): ScanPrice => (price.kind === "table" ? { ...price, food: tableFoods[nextTableFood++] ?? price.food } : price));
  // "Not this?": each food's close foods, ready to be picked as the search's are, with ONE read of
  // their measures.
  const offered = prices.map((price, at) => {
    const was = wordsFound[at];
    const wordsFood = was?.kind === "table" && (price.kind !== "table" || price.food.canonical !== was.food.canonical) ? was.food : null;
    return price.kind === "none" ? [] : offeredFoodsOf(price.kind === "table" ? price.food.canonical : "", wordsFood, around[at] ?? []);
  });
  const offeredItems = new Map((await withMeasures(deps, uniqueFoods(offered.flat()))).map((food) => [food.canonical, food]));
  const closeFor = (at: number): FoodSearchItem[] => (offered[at] ?? []).flatMap((food) => {
    const item = offeredItems.get(food.canonical);
    return item === undefined ? [] : [item];
  });
  const { foods, draftItems, items, unknownItems } = scanSheet(result.evidence, prices, await scanMeasures(deps, prices), closeFor);
  // Foods the model listed that none could be priced: as empty as a reply with none.
  if (items.length === 0) throw await askAgain();

  const scanToken = token();
  // A good photo the model did not name is "Meal", as a renamed-to-nothing
  // meal is (patchMeal below); a photo with nothing to name is a poor one.
  const mealName = result.evidence.meal_name ?? "Meal";
  const draft: Draft = { userId, mealName, foods, items: draftItems };
  const stored = await deps.redis.setex(scanKey(userId, scanToken), SCAN_TTL_SECONDS, JSON.stringify(draft));
  if (!stored) throw new NutritionError(503, "nutrition_unavailable", SCAN_UNAVAILABLE);

  return {
    scanToken,
    mealName,
    items,
    unknownItems,
    photoQuality: "good",
    totals: totals(items),
    confirmed: false,
  };
}

// ── Stage 4: confirm / manual entry ──────────────────────────────────────────

function parseDraft(raw: string, userId: string): Draft {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new NutritionError(400, "invalid_scan", "Invalid or expired scan token.");
  }
  const parsed = draftSchema.safeParse(json);
  if (!parsed.success || parsed.data.userId !== userId) {
    throw new NutritionError(400, "invalid_scan", "Invalid or expired scan token.");
  }
  return parsed.data;
}

const scanClaimKey = (userId: string, value: string): string => `${scanKey(userId, value)}:claim`;

/** One scan is one meal: the first meal to ask holds it, and that same meal can ask again. */
async function claimScan(deps: NutritionDeps, userId: string, value: string, mealId: string, seconds = MEAL_SCAN_SAVE_SECONDS): Promise<void> {
  const key = scanClaimKey(userId, value);
  const first = await deps.redis.setNx(key, seconds, mealId);
  if (first === null) throw new NutritionError(503, "nutrition_unavailable", "Meal confirmation is temporarily unavailable.");
  if (first) return;
  if ((await deps.redis.get(key)) !== mealId) throw new NutritionError(400, "invalid_scan", "Invalid or expired scan token.");
}

async function takeDraft(deps: NutritionDeps, userId: string, value: string): Promise<Draft> {
  const raw = await deps.redis.take(scanKey(userId, value));
  if (raw === null) {
    throw new NutritionError(503, "nutrition_unavailable", "Meal confirmation is temporarily unavailable.");
  }
  if (raw === undefined) throw new NutritionError(400, "invalid_scan", "Invalid or expired scan token.");
  return parseDraft(raw, userId);
}

/** Non-destructive draft read — get, never take: the single-use confirm draft
 *  must survive previews (and a rejected confirm). RedisLike.get conflates
 *  missing and backend-down as null, so callers that need to tell those apart
 *  fall through to takeDraft, whose Lua GET+DEL does distinguish them. */
async function readDraft(deps: NutritionDeps, userId: string, value: string): Promise<Draft | null> {
  const raw = await deps.redis.get(scanKey(userId, value));
  return raw === null ? null : parseDraft(raw, userId);
}

/** Preview's read: degrades to 400 whether the draft is missing or Redis is
 *  down (the client falls back to the analysis estimates either way). */
async function peekDraft(deps: NutritionDeps, userId: string, value: string): Promise<Draft> {
  const draft = await readDraft(deps, userId, value);
  if (draft === null) throw new NutritionError(400, "invalid_scan", "Invalid or expired scan token.");
  return draft;
}

/** Photo confirm/preview item resolution (Card 5c — meal composition). A
 *  chosen item either belongs to the scan draft (its rung is preserved unless
 *  the user re-measured it with a dish) or is an EXTRA the user added by search
 *  (the oats-with-milk case) — resolved via findFood at rung 'default'; the
 *  canonical cache makes OFF foods loggable here too. `original` is the item's
 *  pre-edit draft estimate, or null for an extra (an extra was never estimated,
 *  so it is EXCLUDED from the Stage-5 correction pair entirely — an addition is
 *  not an estimate error; DECISIONS 2026-07-17). ONE implementation for confirm
 *  and preview so live math cannot diverge from what is saved (T3). */
/** A person's own food (ROADMAP Stage 5 33b-i) goes under a name of this kind, which no list answers
 *  to (`findFood`), so it is only ever priced by the numbers the meal keeps for it. */
const OWN_CANONICAL_PREFIX = "own_";

/** A person's own food as a meal keeps it: its name, the grams eaten, priced by their own protein,
 *  carbs and fat (`ownPer100g`), under a canonical of its own in the meal. */
export function ownFoodItem(choice: OwnFoodItem, taken: Set<string>): MealItem {
  const figures = ownPer100g(choice.own, choice.grams);
  if (figures === null) throw ownNumbersTooHeavy(choice.grams);
  const base = `${OWN_CANONICAL_PREFIX}${slug(choice.name).slice(0, 100) || "food"}`;
  let canonical = base;
  for (let k = 2; taken.has(canonical); k++) canonical = `${base}_${String(k)}`;
  taken.add(canonical);
  const food: FoodReference = {
    canonical, name: choice.name, ...figures, fiberG: null, serving: choice.grams, unit: "g", source: "estimate", more: MORE_NOT_KNOWN,
  };
  return { ...nutritionItem(food, choice.grams, [choice.grams, choice.grams], "default"), nutritionSource: "own", per100g: figures };
}

/** A new meal's foods priced in their order: a person's own by their numbers, the rest by
 *  `priceTable` (the lists, or the scan's draft), as `asPriced` gives an own food's item back. */
async function withOwnFoods<T>(
  choices: readonly MealChoice[],
  priceTable: (table: ChosenItem[]) => Promise<T[]>,
  asPriced: (item: MealItem) => T,
): Promise<T[]> {
  const table = choices.filter((c): c is ChosenItem => !isOwnFood(c));
  const priced = table.length === 0 ? [] : await priceTable(table);
  const taken = new Set(table.map((c) => c.canonical));
  let next = 0;
  return choices.map((choice) => {
    if (isOwnFood(choice)) return asPriced(ownFoodItem(choice, taken));
    const item = priced[next];
    next += 1;
    if (item === undefined) throw new Error("a food of the lists was not priced");
    return item;
  });
}

async function resolveDraftItems(
  deps: NutritionDeps,
  userId: string,
  draft: Draft,
  chosenItems: readonly ChosenItem[],
): Promise<{ item: MealItem; original: MealItem | null }[]> {
  const found: { food: FoodReference; estimate: Draft["items"][number] | null }[] = [];
  for (const chosen of chosenItems) {
    const food = draft.foods.find((f) => f.canonical === chosen.canonical);
    const estimate = draft.items.find((i) => i.canonical === chosen.canonical);
    if (food !== undefined && estimate !== undefined) {
      found.push({ food, estimate });
      continue;
    }
    const extra = await findFood(deps, chosen.canonical, true, userId);
    if (extra === null) throw new NutritionError(400, "unknown_food", "Food reference not found.");
    found.push({ food: extra, estimate: null });
  }
  const foods = await withMore(deps, found.map((f) => f.food));
  const measures = await measuresForChosen(deps, chosenItems, foods);
  const resolved: { item: MealItem; original: MealItem | null }[] = [];
  const priced = found.flatMap(({ estimate }, at) => {
    const food = foods[at];
    return food === undefined ? [] : [{ food, estimate }];
  });
  const shared = await sharedDishGrams(deps, userId, chosenItems, measures);
  for (const [at, { chosen, food: { food, estimate }, measures: own }] of withFoods(chosenItems, priced, measures).entries()) {
    const amount = await amountOf(deps, userId, chosen, own, shared.get(at));
    // User-chosen amount collapses the range; a dishware measure overrides the rung
    // to 'user_dishware', otherwise the estimate's rung is preserved.
    resolved.push(estimate === null
      ? { item: nutritionItem(food, amount.grams, [amount.grams, amount.grams], amount.dishwareRung ?? "default", amount.measure), original: null }
      : {
          item: withSeenAs(nutritionItem(food, amount.grams, [amount.grams, amount.grams], amount.dishwareRung ?? estimate.portionSource, amount.measure), estimate.seenAs),
          original: nutritionItem(food, estimate.gramsPoint, estimate.gramsRange, estimate.portionSource),
        });
  }
  return resolved;
}

/** Resolve every chosen item against the draft (extras included) into the meal
 *  items plus the estimated-only Stage-5 correction pair. Pure w.r.t. Redis —
 *  it does not consume the draft, so a rejection here never burns the scan. */
async function buildConfirmItems(
  deps: NutritionDeps,
  userId: string,
  draft: Draft,
  input: ConfirmMealRequest,
): Promise<{ items: MealItem[]; originalItems: MealItem[]; correctedItems: MealItem[] }> {
  const items: MealItem[] = [];
  const originalItems: MealItem[] = [];
  const correctedItems: MealItem[] = [];
  const resolved = await withOwnFoods(input.items, (table) => resolveDraftItems(deps, userId, draft, table), (item) => ({ item, original: null }));
  for (const { item, original } of resolved) {
    items.push(item);
    // Only ESTIMATED items form the Stage-5 correction pair. An added item was
    // never estimated, so it belongs to the meal but not to the estimate-error
    // signal (T3 Card 5c; DECISIONS 2026-07-12 T3 finding 3).
    if (original !== null) {
      originalItems.push(original);
      correctedItems.push(item);
    }
  }
  return { items, originalItems, correctedItems };
}

/** A meal as the save route answers it: `created` false when the phone's id
 *  already was this person's meal, and nothing was written. */
export interface SavedMeal { meal: Meal; created: boolean }

/** Every meal's items are read back by the server and by the phones through `mealItemSchema`: one it
 *  refuses, kept, would answer 500 on every send of its save, which the phone tries again for a day
 *  (the food hunt's A4, A5), or be shown on no phone. It is our own fault, so it is reported, with where
 *  the shape refused it and never the values, and answered with `refusal`. */
function storable(deps: Pick<NutritionDeps, "log" | "reportError">, items: readonly MealItem[], requestId: string, refusal: () => NutritionError): void {
  const parsed = mealItemSchema.array().safeParse(items);
  if (parsed.success) return;
  const issues = parsed.error.issues.slice(0, 5).map((issue) => `${issue.path.join(".")}:${issue.code}`).join(", ");
  deps.log.error({ event: "nutrition.meal_unreadable", issues, requestId }, "meal items the shape refuses");
  deps.reportError(new Error(`meal items unreadable: ${issues}`), requestId);
  throw refusal();
}

const mealUnreadable = (): NutritionError => new NutritionError(400, "meal_unreadable", "This meal couldn’t be saved. Add it again.");
const foodUnreadable = (): NutritionError => new NutritionError(400, "food_unreadable", "This food’s numbers can’t be used. Pick another food.");
// A change the server cannot keep leaves the meal as it was saved: it is never "add it again" (round one, High 2).
const changeUnreadable = (): NutritionError => new NutritionError(400, "change_unreadable", "This change couldn’t be saved. Open the meal and make the change again.");

/** Writes the meal: under the phone's own id once (ROADMAP 32a), or as a new meal
 *  each time where no id was sent. `claim`, with an id, runs before the meal is
 *  kept and its throw leaves none. An id that is somebody else's meal is a 404,
 *  the answer a read of it gives. */
async function writeMeal(
  deps: NutritionDeps,
  userId: string,
  id: string | undefined,
  write: repo.MealWrite,
  requestId: string,
  claim?: () => Promise<unknown>,
): Promise<SavedMeal> {
  storable(deps, write.items, requestId, mealUnreadable);
  if (id === undefined) {
    await claim?.();
    const row = await repo.createMeal(deps.sql, userId, write);
    await keepTodaysTargets(deps, userId, row.takenAt);
    await awardMealBadges(deps, userId);
    return { meal: asMeal(row), created: true };
  }
  const saved = await repo.createMealOnce(deps.sql, userId, id, write, claim);
  if (saved === null) throw new NutritionError(404, "not_found", "Meal not found.");
  if (saved.created) {
    await keepTodaysTargets(deps, userId, saved.meal.takenAt);
    await awardMealBadges(deps, userId);
  }
  return { meal: asMeal(saved.meal), created: saved.created };
}

/** The meal this person already saved under the phone's id, if any. */
async function alreadySaved(deps: NutritionDeps, userId: string, id: string | undefined): Promise<SavedMeal | null> {
  if (id === undefined) return null;
  const row = await repo.getMeal(deps.sql, userId, id);
  return row === null ? null : { meal: asMeal(row), created: false };
}

const confirmWrite = (
  input: ConfirmMealRequest,
  draft: Draft,
  built: { items: MealItem[]; originalItems: MealItem[]; correctedItems: MealItem[] },
): repo.MealWrite => ({
  correctedItems: built.correctedItems,
  takenAt: new Date(input.takenAt),
  mealType: input.mealType ?? null,
  mealName: draft.mealName,
  items: built.items,
  origin: "photo",
  originalItems: built.originalItems,
});

export async function confirmMeal(deps: NutritionDeps, userId: string, input: ConfirmMealRequest, requestId: string): Promise<SavedMeal> {
  const kept = await alreadySaved(deps, userId, input.id);
  if (kept !== null) return kept;
  try {
    return await confirmNewMeal(deps, userId, input, requestId);
  } catch (err) {
    // The photo is gone: a send of this same meal may have taken it and be saving
    // now. Wait for that save to end, and answer with its meal.
    if (input.id === undefined || !(err instanceof NutritionError) || err.code !== "invalid_scan") throw err;
    const row = await repo.getMealOnceSaved(deps.sql, userId, input.id);
    if (row === null) throw err;
    return { meal: asMeal(row), created: false };
  }
}

async function confirmNewMeal(deps: NutritionDeps, userId: string, input: ConfirmMealRequest, requestId: string): Promise<SavedMeal> {
  // Resolve EVERYTHING before consuming the single-use draft (T3 Card 5c).
  // takeDraft is destructive, so resolving after it meant one unresolvable
  // item (an added ingredient whose canonical has aged out of the food cache)
  // destroyed the scan: the 400 left the user with a dead scanToken and no way
  // back except another photo — a fresh vision call and another quota unit.
  const peeked = await readDraft(deps, userId, input.scanToken);
  if (peeked !== null) {
    const built = await buildConfirmItems(deps, userId, peeked, input);
    // Everything that could reject has passed. The scan is claimed for this one meal, inside the save,
    // and taken only once that has committed: a save lost on the way (a dropped connection) can be sent
    // again under its id, and any other meal is still refused. Two at once: one claims, the other's 400.
    const mealId = input.id ?? randomUUID();
    const claim = { held: false };
    let saved: SavedMeal;
    try {
      saved = await writeMeal(deps, userId, input.id, confirmWrite(input, peeked, built), requestId, async () => {
        await claimScan(deps, userId, input.scanToken, mealId);
        claim.held = true;
      });
    } catch (err) {
      // With no id nothing can send this same meal again, so its claim goes with it.
      if (claim.held && input.id === undefined) await deps.redis.del(scanClaimKey(userId, input.scanToken));
      throw err;
    }
    await deps.redis.take(scanKey(userId, input.scanToken));
    return saved;
  }
  // get() returned null: the draft is expired, OR Redis was momentarily down.
  // take()'s Lua GET+DEL distinguishes them (undefined → 400, null → 503) and,
  // if Redis flapped back up in the window, returns the LIVE draft — which we
  // must not discard by blindly throwing 400 (T3 F3: that path was added to
  // stop scans being burned, and would itself burn a recovered one). Build
  // from the taken draft (already consumed, so a resolve failure here burns it
  // — accepted only in this rare flap window).
  // Taking it here is for good, so an id that cannot be this meal's is answered
  // first: somebody else's is the 404 it would be, and the photo stays to be saved.
  if (input.id !== undefined && (await repo.mealIdTaken(deps.sql, input.id))) {
    const kept = await alreadySaved(deps, userId, input.id);
    if (kept !== null) return kept;
    throw new NutritionError(404, "not_found", "Meal not found.");
  }
  // A save under way holds the scan until it commits, so this path asks the same claim first.
  // Not yet known to be a scan, and taken straight after, so its claim is short.
  await claimScan(deps, userId, input.scanToken, input.id ?? randomUUID(), 60);
  const recovered = await takeDraft(deps, userId, input.scanToken);
  const built = await buildConfirmItems(deps, userId, recovered, input);
  return await writeMeal(deps, userId, input.id, confirmWrite(input, recovered, built), requestId);
}

/** Search-resolved items for the manual flow — ONE implementation shared by
 *  createManualMeal and previewMeal (T3: divergence here is a trust bug). */
export async function resolveChosenItems(
  deps: NutritionDeps,
  userId: string,
  chosenItems: readonly ChosenItem[],
  /** False where one request may hold many foods (a diet plan's day): only a food a
   *  search already returned is priced, and none is searched for by its name. */
  search = true,
): Promise<MealItem[]> {
  const foods: FoodReference[] = [];
  for (const chosen of chosenItems) {
    const food = await findFood(deps, chosen.canonical, search, userId);
    if (food === null) throw new NutritionError(400, "unknown_food", "Food reference not found.");
    foods.push(food);
  }
  const measures = await measuresForChosen(deps, chosenItems, foods);
  const items: MealItem[] = [];
  const shared = await sharedDishGrams(deps, userId, chosenItems, measures);
  for (const [at, { chosen, food, measures: own }] of withFoods(chosenItems, await withMore(deps, foods), measures).entries()) {
    const amount = await amountOf(deps, userId, chosen, own, shared.get(at));
    items.push(nutritionItem(food, amount.grams, [amount.grams, amount.grams], amount.dishwareRung ?? "default", amount.measure));
  }
  return items;
}

/** GAP-2 ruling: manual logging — items resolve via food search; grams are
 *  user-chosen so ranges collapse; origin='manual'. */
export async function createManualMeal(deps: NutritionDeps, userId: string, input: ManualMealRequest, requestId: string): Promise<SavedMeal> {
  const kept = await alreadySaved(deps, userId, input.id);
  if (kept !== null) return kept;
  const items = (await plannedItems(deps, userId, input)) ?? (await withOwnFoods(input.items, (table) => resolveChosenItems(deps, userId, table), (item) => item));
  return await writeMeal(deps, userId, input.id, {
    takenAt: new Date(input.takenAt),
    mealType: input.mealType ?? null,
    mealName: input.mealName,
    items,
    origin: "manual",
  }, requestId);
}

/** A meal logged from the person's own plan (34e-ii-b): the plan's own items, at the numbers it showed,
 *  while that meal of the plan still holds the foods sent at those amounts. A product whose search is
 *  forgotten, or whose list has changed since, still logs as the plan showed it. Otherwise none. */
async function plannedItems(deps: NutritionDeps, userId: string, input: ManualMealRequest): Promise<MealItem[] | null> {
  if (input.planned === undefined) return null;
  const plan = await getStoredDietPlan(deps.sql, userId);
  const items = plan.days[input.planned.day - 1]?.[input.planned.meal]?.items;
  if (items === undefined || items.length !== input.items.length) return null;
  const same = input.items.every((choice, at) => {
    const item = items[at];
    if (item === undefined) return false;
    // The food exactly as the plan sends it back, an own food's numbers too: a meal kept on the phone
    // from before the person changed it is priced as it was sent, never at the plan's new numbers.
    const kept = planItemChoice(item);
    if (isOwnFood(choice)) {
      return isOwnFood(kept) && choice.name === kept.name && choice.grams === kept.grams &&
        choice.own.proteinG === kept.own.proteinG && choice.own.carbsG === kept.own.carbsG && choice.own.fatG === kept.own.fatG;
    }
    return !isOwnFood(kept) && "grams" in choice && "grams" in kept && choice.canonical === kept.canonical && choice.grams === kept.grams;
  });
  return same ? items.map((item) => ({ ...item })) : null;
}

/** Kd-approved 2026-07-16 (Card-5a smoke): live preview — NOTHING persists,
 *  NO quota (no AI spend; food lookups are curated/cache-fronted). PREVIEW
 *  MUST EQUAL WHAT CONFIRM WOULD SAVE (T3 finding): with a scanToken, foods
 *  resolve from the SAME draft snapshot confirmMeal will read (peeked, never
 *  taken — the single-use draft survives previews) with the estimate's rung
 *  preserved, mirroring confirmMeal exactly; without one, items resolve via
 *  resolveChosenItems, mirroring createManualMeal exactly. */
export async function previewMeal(
  deps: NutritionDeps,
  userId: string,
  input: PreviewMealRequest,
  requestId: string,
): Promise<MealPreview> {
  if (input.scanToken === undefined) {
    const items = await withOwnFoods(input.items, (table) => resolveChosenItems(deps, userId, table), (item) => item);
    storable(deps, items, requestId, foodUnreadable);
    return { items, totals: totals(items) };
  }
  const draft = await peekDraft(deps, userId, input.scanToken);
  // Same resolution as confirmMeal (extras + dishware included) so preview == save.
  const items = await withOwnFoods(input.items, async (table) => (await resolveDraftItems(deps, userId, draft, table)).map(({ item }) => item), (item) => item);
  storable(deps, items, requestId, foodUnreadable);
  return { items, totals: totals(items) };
}

// ── reads / edits ────────────────────────────────────────────────────────────

export async function listMeals(
  deps: NutritionDeps,
  userId: string,
  limit: number,
  cursor: { at: Date; id: string } | null,
  floor: Date | null,
  requestId: string,
): Promise<{ items: Meal[]; next: { takenAt: Date; id: string } | null }> {
  const listed = await repo.listMeals(deps.sql, userId, limit, cursor, floor);
  const page = listed.slice(0, limit);
  const items: Meal[] = [];
  for (const meal of page) {
    // Left out, logged and reported, the meal's id only: one row must not cost the page (the food hunt's B1),
    // and a meal nobody sees is a fault of ours Kd hears of (round one, Low 1).
    if (meal.row === null) {
      deps.log.error({ event: "nutrition.meal_unreadable", mealId: meal.id, requestId }, "a stored meal's items cannot be read");
      deps.reportError(new Error(`stored meal unreadable: ${meal.id}`), requestId);
    } else items.push(asMeal(meal.row));
  }
  // The page goes on from its last row, read or not.
  return { items, next: listed.length > limit ? (page.at(-1) ?? null) : null };
}

export async function getMeal(deps: NutritionDeps, userId: string, id: string): Promise<Meal | null> {
  const row = await repo.getMeal(deps.sql, userId, id);
  return row === null ? null : asMeal(row);
}

// ── changing a food already logged (ROADMAP 7a-iv-g; RULINGS 2026-09-17) ─────

/** An edit that names a food and its amount, as against one that keeps a saved
 *  item as it is. */
type FoodEdit = Extract<MealEditItem, { canonical: string }>;

/** The figures a saved item carries from a scan, which no table has: an estimate's
 *  own, or the estimate a person's own numbers were typed over. */
const scanFiguresOf = (item: MealItem): Per100g | null =>
  item.nutritionSource === "estimate" ? (item.per100g ?? null)
    : item.nutritionSource === "own" ? (item.scanEstimate ?? null)
      : null;

/** A saved item's ten further figures back to per 100 g. */
function morePer100g(item: MealItem): MoreNutrients {
  const saved = item.more;
  if (saved === undefined || item.gramsPoint <= 0) return MORE_NOT_KNOWN;
  return moreNutrientsSchema.parse(Object.fromEntries(Object.entries(saved).map(([key, value]) => [key, value === null ? null : (value * 100) / item.gramsPoint])));
}

/** A saved item's food by figures it carries — never by anything a request sends:
 *  weighed by grams and ounces alone, as a scan's estimate is. With no figures it
 *  prices nothing, and only an item priced by the person's own numbers stands on it
 *  (a packaged product whose entry is no longer in the cache). */
const savedFood = (item: MealItem, figures: Per100g | null): FoodReference => ({
  canonical: item.canonical, name: item.name,
  kcal: figures?.kcal ?? 0, proteinG: figures?.proteinG ?? 0, carbsG: figures?.carbsG ?? 0, fatG: figures?.fatG ?? 0,
  fiberG: null, serving: item.gramsPoint, unit: "g", source: "estimate",
});

/** The food a saved item is weighed by, and priced by unless the person's own
 *  numbers price it: the scan's figures it carries (no table has that food), else
 *  its table's entry, as when it was saved; null where no table has it now. */
async function foodOfItem(deps: NutritionDeps, userId: string, item: MealItem | undefined, canonical: string, search = true): Promise<FoodReference | null> {
  const scanned = item === undefined ? null : scanFiguresOf(item);
  if (item !== undefined && scanned !== null) return savedFood(item, scanned);
  const now = await findFood(deps, canonical, search, userId);
  const source = item?.canonical === canonical && (isPackagedCanonical(canonical) || canonical.startsWith(LABEL_CANONICAL_PREFIX)) ? item.nutritionSource : null;
  const figures = item?.per100g;
  if (item === undefined || figures === undefined || (source !== "openfoodfacts" && source !== "usda" && source !== "label")) return now;
  // The same packaged product at a new amount: the figures it was saved at, by today's measures where
  // the list still has it, and its ten further figures as it was saved with them per 100 g, or, for a
  // meal saved before those were kept, grown from the saved ones.
  const base = now ?? savedFood(item, figures);
  return { ...base, canonical, name: item.name, ...figures, source, more: item.more100 ?? morePer100g(item) };
}

/** The person's own numbers an edited food is priced by, per 100 g, or null for its
 *  food's: typed now, for the grams the edit weighs; taken away (null); or, left out
 *  of the edit, the saved item's own, grown or shrunk with its amount. */
function ownFigures(edit: FoodEdit, prior: MealItem | undefined, grams: number): Per100g | null {
  if (edit.own === null) return null;
  if (edit.own === undefined) return prior?.nutritionSource === "own" ? (prior.per100g ?? null) : null;
  const figures = ownPer100g(edit.own, grams);
  if (figures === null) throw ownNumbersTooHeavy(grams);
  return figures;
}

function ownNumbersTooHeavy(grams: number): NutritionError {
  return new NutritionError(
    400,
    "own_numbers_too_heavy",
    `Protein, carbs and fat together can't weigh more than the food itself (${gramsFigure.format(grams)} g).`,
  );
}

/** Grams in a refusal: up to one decimal, en-US, as the screen writes them. */
const gramsFigure = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

/** A saved meal's items after an edit — ONE implementation for the edit and its
 *  preview, so what is shown is what is saved. Each edit is the saved item it
 *  names, or stands in the place of (`savedPlaces`); a kept item is that item
 *  exactly as saved; a food left out is removed from the meal. An edited food is
 *  weighed by its own measures and priced by its table, by the scan's figures the
 *  item carries, or by the person's own numbers (`ownFigures`); their numbers
 *  keep, marked `own`, the scan's estimate they were typed over. */
async function editedItems(
  deps: NutritionDeps,
  userId: string,
  saved: readonly MealItem[],
  edits: readonly MealEditItem[],
  readAt: string,
): Promise<MealItem[]> {
  // Made from another state of the items (a food added in another tab since),
  // its places would name the wrong foods and leave out the new one: refused.
  // The save checks the same again under the row's lock (repo.updateMeal).
  const places = itemsVersion(saved) === readAt ? savedPlaces(saved, edits) : null;
  if (places === null) throw mealChanged();
  const changed = edits.flatMap((edit, at) => {
    const place = places[at] ?? null;
    return "canonical" in edit ? [{ edit, prior: place === null ? undefined : saved[place], at }] : [];
  });
  const foods: FoodReference[] = [];
  for (const { edit, prior } of changed) {
    const food = await foodOfItem(deps, userId, prior, edit.canonical);
    // A food no table has any more is weighed by grams alone, and only where the
    // person's own numbers price it: kept from the saved item, or typed now.
    const ownPrices = edit.own !== null && (edit.own !== undefined || (prior?.nutritionSource === "own" && prior.per100g !== undefined));
    if (food === null && (prior === undefined || !ownPrices)) {
      throw new NutritionError(400, "unknown_food", "Food reference not found.");
    }
    foods.push(food ?? savedFood(prior ?? unreachable(), null));
  }
  const figured = await withMore(deps, foods);
  const measures = await measuresForChosen(deps, changed.map((c) => c.edit), foods);
  const priced = new Map<number, MealItem>();
  const shared = await sharedDishGrams(deps, userId, changed.map((c) => c.edit), measures);
  for (const [n, { edit, prior, at }] of changed.entries()) {
    const food = figured[n];
    if (food === undefined) continue;
    const amount = await amountOf(deps, userId, edit, measures[n] ?? [], shared.get(n));
    // T3 P2.6a finding 3: a grams edit must PRESERVE the item's existing
    // rung (same rule as confirmMeal) — only items new to the meal are
    // 'default'. 'legacy'/'anchor' rows can't re-enter the item enum; they
    // normalize to 'default'. Card 5c2: re-measuring with a dish overrides
    // the rung to 'user_dishware'.
    const rungBefore = prior?.portionSource;
    const preserved = rungBefore === "user_dishware" || rungBefore === "regional_prior" ? rungBefore : "default";
    const rung = amount.dishwareRung ?? preserved;
    // An edit that sends an item back at the grams it holds keeps the measure it
    // was logged by; any other grams are grams.
    const kept = "grams" in edit && prior?.measure !== undefined && prior.gramsPoint === edit.grams ? prior.measure : null;
    const measure = amount.measure ?? kept;
    const figures = ownFigures(edit, prior, amount.grams);
    const item = nutritionItem(figures === null ? food : { ...food, ...figures, more: MORE_NOT_KNOWN }, amount.grams, [amount.grams, amount.grams], rung, measure);
    const scanned = prior === undefined ? null : scanFiguresOf(prior);
    // What the photo saw stays the title while the food is the same one priced by its own numbers.
    const seenAs = prior?.canonical === edit.canonical ? prior.seenAs : undefined;
    priced.set(at, figures === null ? withSeenAs(item, seenAs) : {
      ...item,
      nutritionSource: "own",
      per100g: figures,
      ...(scanned === null ? {} : { scanEstimate: scanned }),
    });
  }
  return edits.map((edit, at) => {
    const item = priced.get(at) ?? (edit.from === undefined ? undefined : saved[edit.from]);
    if (item === undefined) throw new Error("an edited item was neither priced nor kept");
    return item;
  });
}

const unreachable = (): never => {
  throw new Error("a food with no table and no saved item reached its weighing");
};

const mealChanged = (): NutritionError =>
  new NutritionError(409, "meal_changed", "This meal has changed since it was opened. Open it again.");

/** What a saved meal's items would come to after an edit, nothing saved (the
 *  screen's live numbers while a logged food is changed); null for a meal that is
 *  not this person's. */
export async function previewMealEdit(
  deps: NutritionDeps,
  userId: string,
  id: string,
  input: MealEditPreviewRequest,
  requestId: string,
): Promise<MealPreview | null> {
  const meal = await repo.getMeal(deps.sql, userId, id);
  if (meal === null) return null;
  const items = await editedItems(deps, userId, meal.items, input.items, input.itemsVersion);
  storable(deps, items, requestId, foodUnreadable);
  return { items, totals: totals(items) };
}

/** Each of a saved meal's items' measures, `[i]` for `items[i]`, with ONE read of
 *  the USDA measures they share — what the food can be logged by now, so a logged
 *  food opens in the measure picker. An item priced by the scan's figures, or whose
 *  food no table has now, is weighed by grams and ounces. Null for a meal that is
 *  not this person's. */
export async function mealMeasures(deps: NutritionDeps, userId: string, id: string): Promise<FoodMeasure[][] | null> {
  const meal = await repo.getMeal(deps.sql, userId, id);
  if (meal === null) return null;
  return await itemsMeasures(deps, userId, meal.items);
}

/** Each kept food's own measures, as the picker offers them. `search` false where the foods are many
 *  (a meal of a diet plan): none is searched for by its name. */
export async function itemsMeasures(deps: NutritionDeps, userId: string, items: readonly MealItem[], search = true): Promise<FoodMeasure[][]> {
  const foods: FoodReference[] = [];
  for (const item of items) foods.push((await foodOfItem(deps, userId, item, item.canonical, search)) ?? savedFood(item, null));
  return await measuresOf(deps, foods);
}

export async function patchMeal(
  deps: NutritionDeps,
  userId: string,
  id: string,
  input: PatchMealRequest,
  requestId: string,
): Promise<Meal | null> {
  // Sent again after it was made: answered with the meal, as a save sent twice is (32a).
  if (input.changeId !== undefined) {
    const made = await repo.mealAfterChange(deps.sql, userId, id, input.changeId);
    if (made !== null) return asMeal(made);
  }
  const before = await repo.getMeal(deps.sql, userId, id);
  if (before === null) return null;
  try {
    // The contract sends items only with the itemsVersion they were read at.
    const items = input.items === undefined || input.itemsVersion === undefined
      ? undefined
      : { items: await editedItems(deps, userId, before.items, input.items, input.itemsVersion), readAt: input.itemsVersion };
    if (items !== undefined) storable(deps, items.items, requestId, changeUnreadable);
    const row = await repo.updateMeal(deps.sql, userId, id, {
      ...(input.takenAt === undefined ? {} : { takenAt: new Date(input.takenAt) }),
      // undefined = keep; explicit null = clear the label.
      ...(input.mealType === undefined ? {} : { mealType: input.mealType }),
      ...(input.mealName === undefined ? {} : { mealName: input.mealName }),
      ...(items === undefined ? {} : { items }),
      ...(input.changeId === undefined ? {} : { changeId: input.changeId }),
    });
    if (row === null) return null;
    await keepTodaysTargets(deps, userId, row.takenAt);
    // A meal moved to another day can finish or undo a week's food challenge (35b); one whose foods
    // changed can reach the day's protein target (Macro Master, 35c-iii).
    // Moved to another day, it may have left a day with no food: only then can anything be taken back.
    if (input.takenAt !== undefined || items !== undefined) await awardMealBadges(deps, userId, { from: before.takenAt, to: row.takenAt });
    return asMeal(row);
  } catch (err) {
    const changed = err instanceof repo.MealChangedError || (err instanceof NutritionError && err.code === "meal_changed");
    if (!changed) throw err;
    // Sent twice at once, the other send can make this very change between this one's check above and its read:
    // answered with the meal, never "changed since it was opened".
    if (input.changeId !== undefined) {
      const made = await repo.mealAfterChange(deps.sql, userId, id, input.changeId);
      if (made !== null) return asMeal(made);
    }
    throw mealChanged();
  }
}

// ── thin service seams (T3 P2.6a finding 4: real functions, not repo
//    re-exports — the module boundary keeps a place for future authz/
//    entitlement hooks) ─────────────────────────────────────────────────────

type ReadDeps = Pick<NutritionDeps, "sql">;

export async function deleteMeal(deps: NutritionDeps, userId: string, id: string): Promise<boolean> {
  const deleted = await repo.deleteMeal(deps.sql, userId, id);
  // A removed meal can undo a week's food challenge, so its XP is worked out again (35b).
  if (deleted) await awardMealBadges(deps, userId, true);
  return deleted;
}
export async function listDishware(
  deps: ReadDeps,
  userId: string,
  limit: number,
  cursor: { at: Date; id: string } | null,
): Promise<repo.DishwareRow[]> {
  return await repo.listDishware(deps.sql, userId, limit, cursor);
}
export async function createDishware(
  deps: ReadDeps,
  userId: string,
  v: CreateDishwareRequest,
): Promise<{ dish: repo.DishwareRow; created: boolean } | null> {
  const { id, ...dish } = v;
  return await repo.createDishware(deps.sql, userId, dish, id);
}
export async function updateDishware(
  deps: ReadDeps,
  userId: string,
  id: string,
  v: Parameters<typeof repo.updateDishware>[3],
): Promise<repo.DishwareRow | null> {
  const standard = standardDish(id);
  if (standard !== null) return await repo.changeStandardDish(deps.sql, userId, standard, v);
  return await repo.updateDishware(deps.sql, userId, id, v);
}
export async function deleteDishware(deps: ReadDeps, userId: string, id: string): Promise<boolean> {
  return await repo.deleteDishware(deps.sql, userId, id);
}
export async function listMeasurements(
  deps: ReadDeps,
  userId: string,
  limit: number,
  cursor: { at: Date; id: string } | null,
  floor: Date | null,
): Promise<repo.MeasurementRow[]> {
  return await repo.listMeasurements(deps.sql, userId, limit, cursor, floor);
}
/** The three history writes refuse an account that is not active (a request
 *  that passed sign-in and then waited behind the account's deletion) with the
 *  answer sign-in gives every request after a deletion — the same 401 from
 *  all three, whatever the write. */
async function activeOnly<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (err: unknown) {
    if (err instanceof repo.AccountNotActiveError) {
      throw new NutritionError(401, "unauthorized", "authentication required");
    }
    throw err;
  }
}
export async function createMeasurement(
  deps: ReadDeps,
  userId: string,
  v: Parameters<typeof repo.createMeasurement>[2],
): Promise<repo.MeasurementRow | null> {
  return await activeOnly(() => repo.createMeasurement(deps.sql, userId, v));
}
export async function updateMeasurement(
  deps: ReadDeps,
  userId: string,
  id: string,
  v: Parameters<typeof repo.updateMeasurement>[3],
): Promise<repo.MeasurementRow | null> {
  return await activeOnly(() => repo.updateMeasurement(deps.sql, userId, id, v));
}
export async function deleteMeasurement(deps: ReadDeps, userId: string, id: string): Promise<boolean> {
  return await activeOnly(() => repo.deleteMeasurement(deps.sql, userId, id));
}
/** Weighings from another app through Google Health Connect (ROADMAP 40c), each kept once; then, where one was added, the
 *  day's targets follow the person's weight, as they do after a weigh-in logged in KWAZO. What became of each, in the
 *  order sent. */
export async function saveWeighInsFromApp(
  deps: Pick<NutritionDeps, "sql" | "log">,
  userId: string,
  list: readonly WeighInFromApp[],
  now: Date,
): Promise<WeighInsFromAppResponse> {
  const decided = await activeOnly(() => repo.saveWeighInsFromApp(deps.sql, userId, list, now));
  const results = list.map((w) => ({ id: w.id, status: decided.get(w.id) ?? "refused" }));
  if (results.some((r) => r.status === "added")) await keepTodaysTargetsAfterChange(deps, userId);
  return { results };
}

export const CURATED_COUNT = CURATED_FOODS.length;
export const CALC_VERSION_VALUE = CALC_VERSION;
