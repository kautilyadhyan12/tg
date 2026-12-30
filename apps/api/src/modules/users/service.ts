// P2.2 — users service (v1 §6.1 users module): full profile, preferences,
// DPDP Day-0 deletion + 14-day undo (Part 4 §5.2). Auth-owned mechanics
// (one-time tokens, session revocation, emailVerified derivation) are reached
// ONLY through auth's service interface (R7.1) — never its repo or tables.
import type { FastifyBaseLogger } from "fastify";
import type { Sql } from "postgres";
import {
  consumeRestoreToken,
  isUserEmailVerified,
  issueRestoreToken,
  provedEmailCodeLately,
  redeemEmailCode,
  requestEmailCode,
  revokeAllSessions,
} from "../auth/service.js";
import type { AppConfig } from "../../config.js";
import type { RedisLike } from "../../redis.js";
import { bustEntitlements } from "../entitlements/service.js";
import { endLeaversBookings } from "../orgs/classes/bookingChanges.js";
import { endTrainersSessions, endedAuditMeta } from "../orgs/pt/changes.js";
import { emailHmac } from "../orgs/invites/address.js";
import { inviteSettings } from "../orgs/invites/settings.js";
// THE repo-wide "what day is it there" helper. Imported rather than copied: a
// second definition of a calendar day would be a second answer to the only
// question a finish date depends on.
import { dayInTz, safeTimeZone } from "../gamification/streak.js";
import { planAnswersFor } from "../plan/answers.js";
import { missingPlanInputs, noDeficitReasons, resolvePlan } from "../plan/maths.js";
import type { UsersEmailSender } from "./email.js";
import { knownTimeZone } from "../timeZones/repo.js";
import * as repo from "./repo.js";
import { personToday } from "./age.js";
import {
  ADULT_AGE,
  AGREEMENT_WORDING,
  CURRENT_DISCLAIMER_VERSION,
  CURRENT_PARENT_VERSION,
  PARENT_WORDINGS,
  PRIVACY_VERSION,
  TERMS_VERSION,
  consentListResponseSchema,
  consentRecordSchema,
  deriveHealthFlags,
  dietSchema,
  DISCLAIMER_WORDINGS,
  fitnessLevelSchema,
  fitnessProfileSchema,
  healthScreeningSchema,
  mealsPerDaySchema,
  onboardingAnswersSchema,
  onboardingResponseSchema,
  UNANSWERED_HEALTH_SCREENING,
} from "./schemas.js";
import {
  AI_PHOTOS_OFF_WORDING,
  AI_PHOTOS_VERSION,
  AI_PHOTOS_WORDINGS,
  DELETE_PAGE_WORDS,
  LEGAL_FACTS,
  START_WORDS,
  adultOnlyByUs,
  ageOn,
  appAgeFor,
  countryOfLocale,
  countryOfTimeZone,
  genderSchema,
  ownedGymLine,
  type AiPhotosResponse,
  type DateOfBirthChange,
  type DateOfBirthChanged,
  type Gender,
  type SetAiPhotosRequest,
  type StartRequest,
  type StartResponse,
} from "@app/shared";
import type { PhotoStore } from "../orgs/gymPage/photoStore.js";
import { removeIfUnder18 } from "../orgs/pictures/service.js";
import { purgeNow } from "../privacy/purge.js";
import type { RobotAnswer } from "../auth/codes.js";
import { AuthError } from "../auth/errors.js";
import type {
  ConsentListResponse,
  ConsentRecord,
  Diet,
  FitnessProfile,
  HealthScreening,
  OnboardingAnswers,
  OnboardingResponse,
  PatchOnboardingRequest,
  MissingPlanInput,
  MissingSetupAnswer,
  NoDeficitReason,
  PlanAnswers,
  PlanHealth,
  PlanResponse,
  PutFitnessProfileRequest,
  PutHealthScreeningRequest,
  RecordConsentRequest,
  UpdateProfileRequest,
  UserProfile,
} from "./schemas.js";

/** Narrow service-interface export (R7.1) for workouts/gamification: the
 *  users-owned columns the sync path needs (P2.3). */
export async function getUserSyncContext(
  sql: repo.SqlOrTx,
  userId: string,
): Promise<repo.UserSyncContext> {
  return await repo.getSyncContext(sql, userId);
}

/** THE plan for one person, from their stored answers: the one function the
 *  onboarding routes and the macro rings (GET /v1/nutrition/targets) both
 *  read, so the rings and the screens can never show two daily numbers
 *  (ROADMAP 4a-iii). sql-only like getUserSyncContext above, and for the same
 *  reason: NutritionDeps cannot supply UsersDeps. `requestedTimeZone` only
 *  dates the finish; null falls back to the zone the person has stored.
 *
 *  It comes with the reasons this person's plan can hold NO calorie cut, which
 *  the plan's `no_deficit` flag alone cannot answer: that flag is only raised
 *  where there was a cut to refuse (a "lose" plan with a target), and the rings'
 *  own numbers (7a-iv-e) need the rule for every weight choice — an under-18 who
 *  picked "keep my weight" may not type a cut either. Empty when a cut is
 *  allowed, and when the plan is still missing an answer: a number that cannot
 *  be worked out refuses nothing, and the caller says so instead
 *  (`plan_incomplete`). */
export async function getUserPlanAndCutRules(
  sql: repo.SqlOrTx,
  userId: string,
  requestedTimeZone: string | null,
): Promise<{ plan: PlanResponse; noCutReasons: readonly NoDeficitReason[]; answers: PlanAnswers }> {
  const { plan, answers } = await planWithAnswersOf(
    sql,
    userId,
    await repo.getOnboarding(sql, userId),
    requestedTimeZone,
  );
  const noCutReasons =
    answers.age === undefined ? [] : noDeficitReasons({ age: answers.age, health: answers.health ?? null, under18: answers.under18 === true });
  // The answers too, for a reader that needs the weight choice or Safe mode beside the plan (goals).
  return { plan, noCutReasons, answers };
}

/** THE flag every plan route reads (ROADMAP 3b): the stored screening as the
 *  plan calculator's health input — null until the screen is answered, which
 *  the calculator treats as "no condition rule yet". sql-only like the two
 *  above, so the plan route (4a) and the nutrition targets can call it. */
export async function getPlanHealth(sql: repo.SqlOrTx, userId: string): Promise<PlanHealth | null> {
  const row = await repo.getHealthScreening(sql, userId);
  if (row === null) return null;
  const stored = { hasCondition: row.hasCondition, checkFirst: checkFirstOf(row.checkFirst) };
  return { hasCondition: stored.hasCondition, safeMode: deriveHealthFlags(stored).safeMode };
}

/** Screen 9's two answers, for the meal ideas (34d-i): null until answered.
 *  Keyed on the caller's own id, and parsed through the shared enums, so a value
 *  outside them fails loud rather than choosing anybody's food. */
export async function getUserFoodAnswers(sql: Sql, userId: string): Promise<{ diet: Diet | null; mealsPerDay: number | null }> {
  const profile = await repo.getFitnessProfile(sql, userId);
  return { diet: dietSchema.nullable().parse(profile?.diet ?? null), mealsPerDay: mealsPerDaySchema.nullable().parse(profile?.mealsPerDay ?? null) };
}

/** The age (from the date of birth, 14e-i) and setup's gender, for the daily amounts beside the food figures
 *  (Stage 5 34b): null until known. */
export async function getUserAgeAndGender(sql: Sql, userId: string): Promise<{ age: number | null; gender: Gender | null }> {
  const [profile, person] = await Promise.all([repo.getFitnessProfile(sql, userId), repo.personAge(sql, userId)]);
  return { age: person.age, gender: genderSchema.nullable().parse(profile?.gender ?? null) };
}

/** Setup's fitness level, for the weekly challenges (35b): null until answered.
 *  Parsed through the shared enum, so a value outside it fails loud. */
export async function getUserFitnessLevel(sql: Sql, userId: string): Promise<"beginner" | "intermediate" | "advanced" | null> {
  const profile = await repo.getFitnessProfile(sql, userId);
  return fitnessLevelSchema.nullable().parse(profile?.fitnessLevel ?? null);
}

/** The training days a week the person chose in setup, for the perfect week (45a): null until answered. */
export async function getUserTrainingDays(sql: repo.SqlOrTx, userId: string): Promise<number | null> {
  const days = (await repo.getFitnessProfile(sql, userId))?.exerciseFrequency ?? null;
  return days !== null && days >= 1 && days <= 7 ? days : null;
}

/** Typed failure for the central error mapper (R8.1); message client-safe. */
export class UsersError extends Error {
  readonly statusCode: number;
  readonly code: string;
  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = "UsersError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

/** Finishing onboarding while setup still lacks an answer (RULINGS 2026-07-19:
 *  the questions come before the training side), on either route that can
 *  finish it — the onboarding PATCH and the profile PUT. Carries the list so the
 *  screen can send the person to the question that is open — the plan's own
 *  inputs and `health` (4b-i). */
export class OnboardingIncompleteError extends UsersError {
  readonly missing: readonly MissingSetupAnswer[];
  constructor(missing: readonly MissingSetupAnswer[]) {
    super(409, "onboarding_incomplete", "Answer every question before you finish.");
    this.name = "OnboardingIncompleteError";
    this.missing = missing;
  }
}

export interface UsersDeps {
  sql: Sql;
  config: AppConfig;
  redis: RedisLike;
  emailSender: UsersEmailSender;
  log: FastifyBaseLogger;
  /** The clock a gym's removals read; the real one when left out. */
  now?: () => Date;
  /** Where a business's photos are kept: the purge of somebody Before you start turns away removes the
   *  photos of their own posts (14e-i). */
  photos: PhotoStore;
}

async function toUserProfile(sql: Sql, row: repo.ProfileRow): Promise<UserProfile> {
  return {
    id: row.id,
    email: row.email,
    displayName: row.displayName,
    emailVerified: await isUserEmailVerified(sql, row.id),
    locale: row.locale,
    units: row.units,
    timezone: row.timezone,
    weightKg: row.weightKg,
    leaderboardOptOut: row.leaderboardOptOut,
    pushGymMessages: row.pushGymMessages,
    pushPlaces: row.pushPlaces,
    pushComments: row.pushComments,
    pushPayments: row.pushPayments,
    pushStreak: row.pushStreak,
    pushBadges: row.pushBadges,
    pushSummary: row.pushSummary,
    onboardingCompleted: row.onboardingCompleted,
    signUpDisclaimerAgreed: row.signUpDisclaimerAgreed,
    dateOfBirth: row.dateOfBirth,
    under18: row.under18,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function getProfile(deps: UsersDeps, userId: string): Promise<UserProfile> {
  const row = await repo.getProfile(deps.sql, userId);
  // authenticate already proved active; a null here means deleted mid-request.
  if (row === null) throw new UsersError(401, "unauthorized", "authentication required");
  return await toUserProfile(deps.sql, row);
}

export async function updateProfile(
  deps: UsersDeps,
  userId: string,
  patch: UpdateProfileRequest,
  onBefore?: (before: repo.ShownBefore) => void,
): Promise<UserProfile> {
  // A zone is kept by today's name as the database names it (item 42), and one it does not know is not kept: every
  // reader of a person's days hands it to the database, which refused it (37u, the second running hunt's G4). The zone
  // they had stays.
  const kept = { ...patch };
  if (typeof patch.timezone === "string") {
    const zone = await knownTimeZone(deps.sql, patch.timezone);
    if (zone === null) delete kept.timezone;
    else kept.timezone = zone;
  }
  const row = await repo.updateProfile(deps.sql, userId, kept, onBefore);
  if (row === null) throw new UsersError(401, "unauthorized", "authentication required");
  return await toUserProfile(deps.sql, row);
}

// ── onboarding / fitness profile (onboarding-storage card) ──────────────────

/** A user who has never saved onboarding has no row. That is the common case,
 *  not an error, so it reads as the empty profile — never a 404. */
const EMPTY_FITNESS_PROFILE: FitnessProfile = {
  age: null,
  gender: null,
  heightCm: null,
  targetWeightKg: null,
  fitnessLevel: null,
  fitnessGoals: [],
  weightGoal: null,
  exerciseFrequency: null,
  availableEquipment: [],
  trainingPlaces: [],
  sessionDurationMin: null,
  preferredWorkoutTime: null,
  diet: null,
  mealsPerDay: null,
  onboardingCompleted: false,
  updatedAt: null,
};

/** The repo returns the enum columns as plain strings (that is all Postgres
 *  tells us). Re-parsing through the shared schema narrows them to their unions
 *  WITHOUT an `as` cast (R2.2) and turns a row that violates the 0006 CHECKs —
 *  e.g. a future migration widening a CHECK without updating the enum — into a
 *  loud failure instead of malformed data served to the client (R1.3). */
function toFitnessProfile(row: repo.FitnessProfileRow | null, age: number | null): FitnessProfile {
  if (row === null) return { ...EMPTY_FITNESS_PROFILE, age };
  return fitnessProfileSchema.parse({ ...row, age, updatedAt: row.updatedAt.toISOString() });
}

export async function getFitnessProfile(
  deps: UsersDeps,
  userId: string,
): Promise<FitnessProfile> {
  const [row, person] = await Promise.all([repo.getFitnessProfile(deps.sql, userId), repo.personAge(deps.sql, userId)]);
  return toFitnessProfile(row, person.age);
}

/** PUT = full-document replace: absent field → NULL. The absent→NULL rule lives
 *  HERE (once), so the repo takes a fully-resolved write shape.
 *
 *  FINISHING SETUP IS REFUSED HERE ON THE ONBOARDING PATCH'S OWN TERMS (RULINGS
 *  2026-07-19): a save that turns `onboardingCompleted` from false to true is
 *  checked on the answers as saved, in the save's transaction, and a refusal
 *  writes nothing. A true ALREADY stored is kept without the check, because
 *  Settings sends the flag back on every save — so a finished person is never
 *  refused a Settings save over a question the screens have not asked them. */
export async function putFitnessProfile(
  deps: UsersDeps,
  userId: string,
  body: PutFitnessProfileRequest,
): Promise<FitnessProfile> {
  const onboardingCompleted = body.onboardingCompleted ?? false;
  const verify = onboardingCompleted
    ? async (saved: repo.OnboardingRow, tx: repo.SqlOrTx, wasCompleted: boolean): Promise<void> => {
        if (wasCompleted) return;
        const missing = await missingSetupAnswers(tx, userId, saved, null);
        if (missing.length > 0) throw new OnboardingIncompleteError(missing);
      }
    : undefined;
  const row = await repo.upsertFitnessProfile(
    deps.sql,
    userId,
    {
      gender: body.gender ?? null,
      heightCm: body.heightCm ?? null,
      targetWeightKg: body.targetWeightKg ?? null,
      fitnessLevel: body.fitnessLevel ?? null,
      fitnessGoals: body.fitnessGoals ?? [],
      weightGoal: body.weightGoal ?? null,
      exerciseFrequency: body.exerciseFrequency ?? null,
      availableEquipment: body.availableEquipment ?? [],
      trainingPlaces: body.trainingPlaces ?? null,
      sessionDurationMin: body.sessionDurationMin ?? null,
      preferredWorkoutTime: body.preferredWorkoutTime ?? null,
      diet: body.diet ?? null,
      mealsPerDay: body.mealsPerDay ?? null,
      onboardingCompleted,
    },
    verify,
  );
  // No row = the user was deleted mid-request (the upsert is active-only).
  if (row === null) throw new UsersError(401, "unauthorized", "authentication required");
  return toFitnessProfile(row, (await repo.personAge(deps.sql, userId)).age);
}

// ── onboarding v2: save as you go, and the live plan (ROADMAP item 4a) ──────

/** The answers of a person who has saved nothing yet. Every question reads as
 *  unanswered — no defaults anywhere (RULINGS 2026-07-15). */
const EMPTY_ONBOARDING_ANSWERS = {
  weightGoal: null,
  fitnessGoals: [],
  age: null,
  gender: null,
  heightCm: null,
  weightKg: null,
  targetWeightKg: null,
  pace: null,
  dayActivity: null,
  fitnessLevel: null,
  pushUpsMax: null,
  plankHoldSeconds: null,
  trainingDays: null,
  sessionMinutes: null,
  availableEquipment: [],
  trainingPlaces: [],
  diet: null,
  mealsPerDay: null,
  onboardingCompleted: false,
  updatedAt: null,
  startedAt: null,
};

/** The two rows as one set of answers. Re-parsed through the shared contract so
 *  the enum columns (plain strings out of Postgres) are narrowed WITHOUT a cast
 *  (R2.2), and a row that violates a 0026 CHECK fails loud rather than being
 *  served (the `toFitnessProfile` argument, for the same reason).
 *
 *  `trainingDays` and `sessionMinutes` are the screens' words for the columns
 *  0006 already owns — the rename happens here and in the repo's write map, and
 *  nowhere else. */
function toOnboardingAnswers(row: repo.OnboardingRow): OnboardingAnswers {
  const p = row.profile;
  if (p === null) {
    return onboardingAnswersSchema.parse({
      ...EMPTY_ONBOARDING_ANSWERS,
      displayName: row.displayName,
      weightKg: row.weightKg,
      age: row.age,
      under18: row.under18,
    });
  }
  return onboardingAnswersSchema.parse({
    displayName: row.displayName,
    weightGoal: p.weightGoal,
    fitnessGoals: p.fitnessGoals,
    age: row.age,
    under18: row.under18,
    gender: p.gender,
    heightCm: p.heightCm,
    weightKg: row.weightKg,
    targetWeightKg: p.targetWeightKg,
    pace: p.pace,
    dayActivity: p.dayActivity,
    fitnessLevel: p.fitnessLevel,
    pushUpsMax: p.pushUpsMax,
    plankHoldSeconds: p.plankHoldSeconds,
    trainingDays: p.exerciseFrequency,
    sessionMinutes: p.sessionDurationMin,
    availableEquipment: p.availableEquipment,
    trainingPlaces: p.trainingPlaces,
    diet: p.diet,
    mealsPerDay: p.mealsPerDay,
    onboardingCompleted: p.onboardingCompleted,
    updatedAt: p.updatedAt.toISOString(),
    startedAt: p.createdAt.toISOString(),
  });
}

/** Which time zone the day is counted in. The DEVICE's zone wins (RULINGS
 *  2026-07-21: it comes from the device and is never guessed) — the route has
 *  already refused one the runtime does not know, so `requested` is either a
 *  real zone or absent. The person's stored zone is the fallback for a client
 *  that sent none, and UTC is the last resort: the only guess in the ladder,
 *  and the same one every other reader of `users.timezone` makes. */
function resolveTimeZone(requested: string | null, stored: string | null): string {
  return safeTimeZone(requested ?? stored);
}

/** What the PLAN still needs, from the answers as saved. The health screening
 *  is not read: an unanswered health screen is never missing (plan.ts), so it
 *  cannot change this list. */
function missingOnboardingAnswers(row: repo.OnboardingRow, requestedTimeZone: string | null): MissingPlanInput[] {
  const today = dayInTz(new Date(), resolveTimeZone(requestedTimeZone, row.timezone));
  return missingPlanInputs(planAnswersFor({ answers: toOnboardingAnswers(row), health: null, today }));
}

/** What SETUP still needs: the plan's own inputs and the health question
 *  (4b-i). The plan works without the health answer — an unanswered screening
 *  simply applies no condition rule — but finishing must not: a yes turns off
 *  the calorie cut and may turn on Safe mode, so the training side never opens
 *  on a guess about it.
 *
 *  The two food answers are not here since ROADMAP Stage 5 item 14f: setup no
 *  longer asks them. No number reads them, and with either missing every route
 *  that would pick a meal for the person answers `needs_answers` instead
 *  (nutrition/service.ts, dietPlanService.ts), so a diet is never guessed.
 *
 *  The health row is read in the caller's transaction, so the check sees
 *  exactly the rows the save is about to commit. */
async function missingSetupAnswers(
  sql: repo.SqlOrTx,
  userId: string,
  row: repo.OnboardingRow,
  requestedTimeZone: string | null,
): Promise<MissingSetupAnswer[]> {
  const missing: MissingSetupAnswer[] = missingOnboardingAnswers(row, requestedTimeZone);
  if ((await repo.getHealthScreening(sql, userId)) === null) missing.push("health");
  return missing;
}

/** THE plan, from the stored answers. "Today" is the SERVER's clock read in the
 *  person's own time zone — a client sends where it is, never what day it is,
 *  so a finish date cannot be moved by a request body (ROADMAP 4a). */
async function planOf(
  sql: Sql,
  userId: string,
  row: repo.OnboardingRow,
  requestedTimeZone: string | null,
): Promise<PlanResponse> {
  return (await planWithAnswersOf(sql, userId, row, requestedTimeZone)).plan;
}

/** The plan and the answers it was worked out from — one read of each row, so
 *  a caller that needs a rule the plan's own flags do not carry (7a-iv-e) does
 *  not fetch the profile and the screening a second time. */
async function planWithAnswersOf(
  sql: repo.SqlOrTx,
  userId: string,
  row: repo.OnboardingRow,
  requestedTimeZone: string | null,
): Promise<{ plan: PlanResponse; answers: PlanAnswers }> {
  const health = await getPlanHealth(sql, userId);
  const today = dayInTz(new Date(), resolveTimeZone(requestedTimeZone, row.timezone));
  const answers = planAnswersFor({ answers: toOnboardingAnswers(row), health, today });
  return { plan: resolvePlan(answers), answers };
}

async function toOnboardingResponse(
  sql: Sql,
  userId: string,
  row: repo.OnboardingRow,
  requestedTimeZone: string | null,
): Promise<OnboardingResponse> {
  return onboardingResponseSchema.parse({
    answers: toOnboardingAnswers(row),
    ...(await planOf(sql, userId, row, requestedTimeZone)),
  });
}

export async function getOnboarding(
  deps: UsersDeps,
  userId: string,
  requestedTimeZone: string | null,
): Promise<OnboardingResponse> {
  const row = await repo.getOnboarding(deps.sql, userId);
  return await toOnboardingResponse(deps.sql, userId, row, requestedTimeZone);
}

/** One screen's save: PATCH semantics — a field the screen did not ask about is
 *  left alone, and an explicit null clears an answer. The reply carries the
 *  plan the new answers produce, so the number on screen is always the one the
 *  server just stored and never a second round trip out of step with it. */
export async function patchOnboarding(
  deps: UsersDeps,
  userId: string,
  body: PatchOnboardingRequest,
  requestedTimeZone: string | null,
): Promise<OnboardingResponse> {
  // Finishing opens the training side, so it is refused while setup still
  // lacks an answer (RULINGS 2026-07-19) — the plan's inputs, and the health
  // question (4b-i). Checked on the answers AS SAVED, inside the save's own
  // transaction: a body that brings the last answer and finishes is accepted,
  // and a refused one writes nothing at all.
  const verify =
    body.onboardingCompleted === true
      ? async (saved: repo.OnboardingRow, tx: repo.SqlOrTx): Promise<void> => {
          const missing = await missingSetupAnswers(tx, userId, saved, requestedTimeZone);
          if (missing.length > 0) throw new OnboardingIncompleteError(missing);
        }
      : undefined;
  const row = await repo.patchOnboarding(deps.sql, userId, body, verify);
  // No row = the user stopped being active mid-request (the write is
  // active-only), the same answer every other write on this surface gives.
  if (row === null) throw new UsersError(401, "unauthorized", "authentication required");
  return await toOnboardingResponse(deps.sql, userId, row, requestedTimeZone);
}

/** Settings' "Reset onboarding" (RULINGS 2026-07-20: it wipes every answer).
 *  The reply is the empty wizard's: every question open again, the health one
 *  included since 4b-i put it back on screen 8, bar the weight, which lives in
 *  the weigh-in history and stays, as the name does (repo `deleteOnboarding`
 *  says why, and why the consent log is not touched). */
export async function resetOnboarding(
  deps: UsersDeps,
  userId: string,
  requestedTimeZone: string | null,
): Promise<OnboardingResponse> {
  const row = await repo.deleteOnboarding(deps.sql, userId);
  if (row === null) throw new UsersError(401, "unauthorized", "authentication required");
  return await toOnboardingResponse(deps.sql, userId, row, requestedTimeZone);
}

// ── health screening and Safe mode (ROADMAP Stage 1 item 3b) ────────────────

/** The column is a plain string with a CHECK; narrowed once here, failing loud
 *  on a value outside the enum rather than treating it as "cleared". */
function checkFirstOf(raw: string | null): "cleared" | "not_yet" | null {
  if (raw === null) return null;
  if (raw === "cleared" || raw === "not_yet") return raw;
  throw new Error(`user_health_screenings.check_first outside the enum: ${raw}`);
}

/** The response is built from the STORED answer through the one rule
 *  (`deriveHealthFlags`) and re-parsed through the contract, whose refines pin
 *  the derived flags to the answer — so a response that says Safe mode is off
 *  for a "not yet" cannot leave the server. No row is the shared unanswered
 *  shape (`@app/shared`), which the screens fall back to as well, so the two
 *  can never disagree about what "no answer yet" looks like. */
function toHealthScreening(row: repo.HealthScreeningRow | null): HealthScreening {
  if (row === null) return UNANSWERED_HEALTH_SCREENING;
  const stored = { hasCondition: row.hasCondition, checkFirst: checkFirstOf(row.checkFirst) };
  return healthScreeningSchema.parse({
    answered: true,
    ...stored,
    ...deriveHealthFlags(stored),
    updatedAt: row.updatedAt.toISOString(),
  });
}

export async function getHealthScreening(deps: UsersDeps, userId: string): Promise<HealthScreening> {
  return toHealthScreening(await repo.getHealthScreening(deps.sql, userId));
}

/** PUT = the whole screening replaced; saving again is how the person changes
 *  their mind later (Kd 2026-09-09: changeable once signed in, and everything
 *  that reads it updates at once, because nothing derived is stored). */
export async function putHealthScreening(
  deps: UsersDeps,
  userId: string,
  body: PutHealthScreeningRequest,
): Promise<HealthScreening> {
  const row = await repo.upsertHealthScreening(deps.sql, userId, {
    hasCondition: body.hasCondition,
    checkFirst: body.hasCondition ? (body.checkFirst ?? null) : null,
  });
  if (row === null) throw new UsersError(401, "unauthorized", "authentication required");
  return toHealthScreening(row);
}

// ── the consent log ─────────────────────────────────────────────────────────

/** The most rows one GET lists. Exported for its test only. */
export const CONSENT_LIST_LIMIT = 100;

function toConsent(row: repo.ConsentRow): ConsentRecord {
  return consentRecordSchema.parse({ ...row, recordedAt: row.recordedAt.toISOString() });
}

/** Records one tap. The client names the screen and the wording VERSION it
 *  showed; the server writes the text it holds for that version, so the row
 *  can only ever carry words the app has actually shown. An unknown version
 *  is refused: recording a consent to words nobody can produce would be a
 *  record of nothing. */
export async function recordConsent(
  deps: UsersDeps,
  userId: string,
  body: RecordConsentRequest,
): Promise<ConsentRecord> {
  const wording = DISCLAIMER_WORDINGS[body.purpose][body.wordingVersion];
  if (wording === undefined) {
    throw new UsersError(400, "unknown_wording", "That wording version is not one this app has shown.");
  }
  // Since 14e-i the fitness notice is kept only with the date of birth, by Before you start (`startPerson`).
  if (body.purpose === "sign_up") throw new UsersError(409, "update_needed", START_REFUSALS.updateApp);
  const row = await repo.insertConsent(deps.sql, userId, {
    purpose: body.purpose,
    wordingVersion: body.wordingVersion,
    wording,
    appVersion: body.appVersion,
  });
  if (row === null) throw new UsersError(401, "unauthorized", "authentication required");
  return toConsent(row);
}

/** The newest CONSENT_LIST_LIMIT taps and the person's total, parsed through
 *  the contract so a list shorter than its total is always labelled as such. */
export async function listConsents(deps: UsersDeps, userId: string): Promise<ConsentListResponse> {
  const { rows, total } = await repo.listConsents(deps.sql, userId, CONSENT_LIST_LIMIT);
  return consentListResponseSchema.parse({ consents: rows.map(toConsent), total });
}

// ── AI Photo Analysis (41n) ─────────────────────────────────────────────────

export async function aiPhotos(deps: UsersDeps, userId: string): Promise<AiPhotosResponse> {
  return { allowed: await repo.aiPhotosAllowed(deps.sql, userId) };
}

/** Agreed to, in words this app has shown, or turned off. */
export async function setAiPhotos(deps: UsersDeps, userId: string, body: SetAiPhotosRequest): Promise<AiPhotosResponse> {
  const wording = body.allowed ? (Object.hasOwn(AI_PHOTOS_WORDINGS, body.wordingVersion) ? AI_PHOTOS_WORDINGS[body.wordingVersion] : undefined) : AI_PHOTOS_OFF_WORDING;
  if (wording === undefined) throw new UsersError(400, "unknown_wording", "That wording version is not one this app has shown.");
  const allowed = await repo.setAiPhotos(deps.sql, userId, body.allowed, {
    purpose: body.allowed ? "ai_photos" : "ai_photos_off",
    wordingVersion: body.allowed ? body.wordingVersion : AI_PHOTOS_VERSION,
    wording,
    appVersion: body.appVersion,
  });
  if (allowed === null) throw new UsersError(401, "unauthorized", "authentication required");
  return { allowed };
}

/** "Iron House", "Iron House and Lotus Yoga", "Iron House, Lotus Yoga and Pulse". */
function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1] ?? ""}`;
}

/** The refusal an owner reads, in the browser's Delete box and on the phone (19b-ii; Kd,
 *  2026-11-04): Make owner is the console's own name for handing a gym over. */
function ownsGym(gyms: readonly repo.OwnedGym[]): UsersError {
  const names = joinNames(gyms.map((gym) => gym.name));
  return new UsersError(
    409,
    "owns_gym",
    gyms.length === 1
      ? ownedGymLine({ name: names, askedName: null })
      : `You own ${names}. Before you delete your account, make someone else the owner of each.`,
  );
}

// ── Before you start: the date of birth and "I agree" (14e-i) ──────────────────

/** Before you start's refusals, in words a person reads under the screen's Continue. */
export const START_REFUSALS = {
  wordsChanged: "These words have just been updated. Close the app, open it again and read them once more.",
  dateSet: "Your date of birth is already saved. You can change it in Settings.",
  parentNeeded: "You're under 18, so a parent or guardian needs to agree too. Tick the box for them to continue.",
  /** The fitness notice sent alone, as the app before 14e-i sent it: nothing is kept before the age is known. */
  updateApp: "Update KWAZO from Google Play to continue.",
} as const;

/** Continue on Before you start: the date of birth and every tick in one request, so nothing is kept
 *  before the server knows the age. Under the app's age for where the phone is (appAge.ts), the account
 *  is deleted on the spot, with no days to undo it and nothing about the person kept, and the answer
 *  says so; otherwise the date (once) and the agreements are kept. Safe to send twice: a date already
 *  kept answers "started" again, and another date is refused, so an older year cannot be typed later.
 *  The day is the person's own: the phone's zone where the database knows it, then the account's. */
export async function startPerson(deps: UsersDeps, userId: string, body: StartRequest): Promise<StartResponse> {
  const { agreed } = body;
  if (
    agreed.note !== CURRENT_DISCLAIMER_VERSION.sign_up ||
    agreed.terms !== TERMS_VERSION ||
    agreed.privacy !== PRIVACY_VERSION ||
    (agreed.parent !== undefined && agreed.parent !== CURRENT_PARENT_VERSION)
  ) {
    // An app older than this server showed words it has since replaced: opening it again shows them again, so the person
    // is told to update it (43b round one, H1). Words this server does not know are the other way round.
    throw olderApp(agreed)
      ? new UsersError(409, "update_needed", START_REFUSALS.updateApp)
      : new UsersError(409, "words_changed", START_REFUSALS.wordsChanged);
  }
  const note = DISCLAIMER_WORDINGS.sign_up[agreed.note];
  const parentWords = PARENT_WORDINGS[CURRENT_PARENT_VERSION];
  if (note === undefined || parentWords === undefined) throw new Error("startPerson: no words for today's version");
  const row = await repo.getProfile(deps.sql, userId);
  if (row === null) throw new UsersError(401, "unauthorized", "authentication required");
  if (row.dateOfBirth !== null && row.dateOfBirth !== body.dateOfBirth) {
    throw new UsersError(409, "date_set", START_REFUSALS.dateSet);
  }
  const phoneZone = await knownTimeZone(deps.sql, body.timeZone);
  const now = deps.now?.() ?? new Date();
  const today = dayInTz(now, phoneZone ?? safeTimeZone(row.timezone));
  const age = ageOn(body.dateOfBirth, today);
  if (age === null) throw new UsersError(400, "not_a_date", START_WORDS.notADate);
  // THE CORE RULE: under the app's age for every country the phone places the person in, gone.
  if (age < appAgeFor([countryOfTimeZone(body.timeZone), countryOfLocale(body.locale)])) {
    await turnAway(deps, userId, row.email);
    return { result: "turned_away" };
  }
  // Under 18 on the phone's day or on the account's, the day every later read takes (users/age.ts): a parent
  // agrees either way, so the two can never disagree on an 18th birthday.
  const accountAge = ageOn(body.dateOfBirth, await personToday(deps.sql, row.timezone ?? phoneZone, now));
  const minor = age < ADULT_AGE || (accountAge !== null && accountAge < ADULT_AGE);
  if (minor && agreed.parent === undefined) throw new UsersError(409, "parent_needed", START_REFUSALS.parentNeeded);
  const kept = await repo.keepStart(deps.sql, userId, {
    dateOfBirth: body.dateOfBirth,
    timezone: phoneZone,
    consents: [
      { purpose: "sign_up", wordingVersion: agreed.note, wording: note, appVersion: body.appVersion },
      { purpose: "terms", wordingVersion: TERMS_VERSION, wording: AGREEMENT_WORDING, appVersion: body.appVersion },
      { purpose: "privacy", wordingVersion: PRIVACY_VERSION, wording: AGREEMENT_WORDING, appVersion: body.appVersion },
      ...(minor ? [{ purpose: "parent", wordingVersion: CURRENT_PARENT_VERSION, wording: parentWords, appVersion: body.appVersion }] : []),
    ],
  });
  if (kept === null) throw new UsersError(401, "unauthorized", "authentication required");
  if (kept === "date_differs") throw new UsersError(409, "date_set", START_REFUSALS.dateSet);
  return { result: "started" };
}

/** Whether every agreement the phone sent is today's or one this server showed before it: an app not yet updated. The
 *  documents' versions are days, so an earlier day sorts first. */
function olderApp(agreed: StartRequest["agreed"]): boolean {
  const note = agreed.note === CURRENT_DISCLAIMER_VERSION.sign_up || DISCLAIMER_WORDINGS.sign_up[agreed.note] !== undefined;
  const parent = agreed.parent === undefined || agreed.parent === CURRENT_PARENT_VERSION;
  return note && parent && agreed.terms <= TERMS_VERSION && agreed.privacy <= PRIVACY_VERSION;
}

/** Settings' Change refusals (14e-i-c), in words a person reads under the box's Save. */
export const DATE_CHANGE_REFUSALS = {
  /** Under 18 to 18 or over: KWAZO makes that change on writing, never the app (Kd, 2026-12-06). */
  adultByUs: (supportEmail: string | null) =>
    supportEmail === null ? "To change to a date that makes you 18 or over, write to us." : `${START_WORDS.adultByUs} ${supportEmail}.`,
  /** No date yet: Before you start asks it first (the app never shows Settings before it). */
  notStarted: "Choose your date of birth on Before you start first.",
  /** A business's owner whose new date is under the app's age: the account cannot go, so nothing is saved. Never Delete
   *  account's words: they pressed no Delete (round one L2). */
  ownsGym: (names: string, many: boolean) =>
    `That date of birth is under the age KWAZO is for, so your account would be deleted. You own ${names}: make someone else the owner${many ? " of each" : ""} first.`,
} as const;

/** Settings' Change (14e-i-c; Kd, 2026-12-06, as Strava does): a new date of birth, checked as Before you start checks
 *  it. Under the app's age for where the phone is, the account goes on the spot and nothing about the person is kept
 *  (Privacy 12.2); under 18, a parent agrees, as at the start, and their agreement is kept; from under 18 to 18 or over
 *  is refused, KWAZO making that change on writing. Every age rule reads the date as it is now, so nothing else is
 *  written, but a photo of themselves goes (44d). Safe to send twice: the same date is saved again and a parent's agreement already kept is not kept twice. */
export async function changeDateOfBirth(deps: UsersDeps, userId: string, body: DateOfBirthChange): Promise<DateOfBirthChanged> {
  if (body.parent !== undefined && body.parent !== CURRENT_PARENT_VERSION) throw new UsersError(409, "words_changed", START_REFUSALS.wordsChanged);
  const parentWords = PARENT_WORDINGS[CURRENT_PARENT_VERSION];
  if (parentWords === undefined) throw new Error("changeDateOfBirth: no words for today's parent's version");
  const row = await repo.getProfile(deps.sql, userId);
  if (row === null) throw new UsersError(401, "unauthorized", "authentication required");
  if (row.dateOfBirth === null) throw new UsersError(409, "not_started", DATE_CHANGE_REFUSALS.notStarted);
  const phoneZone = await knownTimeZone(deps.sql, body.timeZone);
  const now = deps.now?.() ?? new Date();
  const today = dayInTz(now, phoneZone ?? safeTimeZone(row.timezone));
  const accountToday = await personToday(deps.sql, row.timezone ?? phoneZone, now);
  const age = ageOn(body.dateOfBirth, today);
  const accountAge = ageOn(body.dateOfBirth, accountToday);
  if (age === null || accountAge === null) throw new UsersError(400, "not_a_date", START_WORDS.notADate);
  const days = [today, accountToday];
  // THE CORE RULE, one: under 18 by the date they gave never becomes 18 or over in the app.
  if (adultOnlyByUs(row.dateOfBirth, body.dateOfBirth, days)) {
    throw new UsersError(409, "adult_by_us", DATE_CHANGE_REFUSALS.adultByUs(LEGAL_FACTS.supportEmail));
  }
  // Two: under the app's age for every country the phone places the person in, gone, as on Before you start.
  if (age < appAgeFor([countryOfTimeZone(body.timeZone), countryOfLocale(body.locale)])) {
    await turnAway(deps, userId, row.email, (gyms) =>
      new UsersError(409, "owns_gym", DATE_CHANGE_REFUSALS.ownsGym(joinNames(gyms.map((gym) => gym.name)), gyms.length > 1)),
    );
    return { result: "turned_away" };
  }
  // Three: under 18 on the phone's day or the account's, a parent agrees.
  const minor = age < ADULT_AGE || accountAge < ADULT_AGE;
  if (minor && body.parent === undefined) throw new UsersError(409, "parent_needed", START_REFUSALS.parentNeeded);
  const kept = await repo.changeDateOfBirth(deps.sql, userId, {
    dateOfBirth: body.dateOfBirth,
    timezone: phoneZone,
    // Read again under the row's lock: another change of theirs may have landed since the read above.
    allowed: (before) => before !== null && !adultOnlyByUs(before, body.dateOfBirth, days),
    parent: minor ? { purpose: "parent", wordingVersion: CURRENT_PARENT_VERSION, wording: parentWords, appVersion: body.appVersion } : null,
  });
  if (kept === null) throw new UsersError(401, "unauthorized", "authentication required");
  if (kept === "refused") throw new UsersError(409, "adult_by_us", DATE_CHANGE_REFUSALS.adultByUs(LEGAL_FACTS.supportEmail));
  if (minor) await removeIfUnder18(deps, userId, now);
  return { result: "saved", dateOfBirth: body.dateOfBirth };
}

/** Somebody under the app's age: the account goes as Delete account takes it (memberships closed,
 *  bookings and sessions ended, every sign-in revoked), then the Day-14 purge runs for them at once.
 *  No undo email and no restore link: nothing about them is kept. An owner of a business is refused as
 *  Delete account refuses one, and nothing is kept for them either. */
async function turnAway(
  deps: UsersDeps,
  userId: string,
  email: string | null,
  refuseOwner: (gyms: readonly repo.OwnedGym[]) => UsersError = ownsGym,
): Promise<void> {
  const invites = inviteSettings(deps.config);
  const at = deps.now?.() ?? new Date();
  try {
    await repo.softDeleteUser(
      deps.sql,
      userId,
      invites === null || email === null ? null : emailHmac(invites.hmacKey, email),
      async (tx, gymId) => {
        await endLeaversBookings(tx, gymId, [userId], null);
      },
      async (tx, gymId) => endedAuditMeta(await endTrainersSessions(tx, gymId, userId, at)),
    );
  } catch (err) {
    if (err instanceof repo.OwnsGymError) throw refuseOwner(err.gyms);
    throw err;
  }
  await revokeAllSessions(deps.sql, userId);
  await bustEntitlements(deps.redis, userId);
  await purgeNow({ sql: deps.sql, log: deps.log, photos: deps.photos }, userId, at);
  await repo.forgetTurnedAway(deps.sql, userId);
}

/** Refused before a code is sent or spent: an owner is told at the first press. */
async function refuseOwner(deps: UsersDeps, userId: string): Promise<void> {
  const owned = await repo.openGymsOwnedBy(deps.sql, userId);
  if (owned.length > 0) throw ownsGym(owned);
}

/** Deleting an account is confirmed with a code emailed to the account's own
 *  address (there is no password to ask for — Kd 2026-09-07). The address
 *  comes from the signed-in user's own row, never from the request, so a code
 *  can only ever be sent to, and proved for, the account that is deleting.
 *  The code is bound to the account, so it is counted apart from the codes the
 *  website's page sends to the same address: a stranger asking there can never
 *  use up the app's three a day. */
export async function requestDeleteCode(
  deps: UsersDeps,
  userId: string,
): Promise<{ resendAfterSeconds: number; expiresInSeconds: number }> {
  const row = await repo.getProfile(deps.sql, userId);
  if (row === null) throw new UsersError(401, "unauthorized", "authentication required");
  await refuseOwner(deps, userId);
  if (row.email === null) {
    throw new UsersError(400, "no_email", "This account has no email address, so a code cannot be sent.");
  }
  return await requestEmailCode(
    { sql: deps.sql, config: deps.config, log: deps.log },
    { email: row.email, purpose: "delete_account", boundTo: userId },
    (to, code) => deps.emailSender.sendAccountDeleteCodeEmail(to, code),
  );
}

/** Part 4 §5.2 Day 0: prove the deletion code, then soft-delete + close
 *  memberships + drop push tokens (repo, one tx), revoke every session (auth
 *  service), then the undo email. Idempotent past the code: deleting an
 *  already-deleted account is a quiet success — DELETE must never be an
 *  oracle or a retry hazard (R3.5 spirit). */
export async function deleteAccount(
  deps: UsersDeps,
  userId: string,
  code: string,
): Promise<DeletedAccount> {
  const row = await repo.getProfile(deps.sql, userId);
  if (row === null) throw new UsersError(401, "unauthorized", "authentication required");
  await refuseOwner(deps, userId);
  if (row.email === null) {
    throw new UsersError(400, "no_email", "This account has no email address, so a code cannot be checked.");
  }
  await redeemEmailCode(
    { sql: deps.sql, config: deps.config, log: deps.log },
    { email: row.email, purpose: "delete_account", code, boundTo: userId },
  );
  return await deleteProvedAccount(deps, userId, row.email);
}

/** The website's Delete your account page (21b-ii), for somebody without the app: a code to the
 *  address typed. Sent the same way whether or not the address has an account, under the sign-in
 *  code's own day cap and resend gap, so asking never says which addresses have one. */
export async function requestDeleteCodeByEmail(
  deps: UsersDeps,
  email: string,
  robot: RobotAnswer,
): Promise<{ resendAfterSeconds: number; expiresInSeconds: number }> {
  return await requestEmailCode(
    { sql: deps.sql, config: deps.config, log: deps.log },
    { email, purpose: "delete_account_web", robot },
    (to, code) => deps.emailSender.sendAccountDeleteCodeEmail(to, code),
  );
}

/** The page's Delete: the code is proved FIRST, so only somebody who holds the address learns
 *  anything about it (that it has no account, is already being deleted, or owns a gym). */
export async function deleteAccountByEmail(
  deps: UsersDeps,
  email: string,
  code: string,
): Promise<DeletedAccount> {
  const codeDeps = { sql: deps.sql, config: deps.config, log: deps.log };
  const input = { email, purpose: "delete_account_web" as const, code };
  try {
    await redeemEmailCode(codeDeps, input);
  } catch (err) {
    // The same press sent again after its answer was lost: the person is told where the account
    // stands, never that the code they just used is wrong. A code proved for an account still
    // active proves nothing a second time.
    if (err instanceof AuthError && err.code === "invalid_code" && (await provedEmailCodeLately(codeDeps, input))) {
      const account = await repo.findAccountByEmail(deps.sql, email);
      if (account === null) throw new UsersError(404, "no_account", DELETE_PAGE_WORDS.noAccount);
      if (account.status === "deleted") throw new UsersError(409, "already_deleting", DELETE_PAGE_WORDS.alreadyDeleting);
    }
    throw err;
  }
  const account = await repo.findAccountByEmail(deps.sql, email);
  if (account === null) throw new UsersError(404, "no_account", DELETE_PAGE_WORDS.noAccount);
  if (account.status === "deleted") throw new UsersError(409, "already_deleting", DELETE_PAGE_WORDS.alreadyDeleting);
  if (account.status !== "active") throw new Error(`users.status outside the enum: ${account.status}`);
  await refuseOwner(deps, account.id);
  return await deleteProvedAccount(deps, account.id, email);
}

/** `deletedByAnother`: another request deleted it at the same instant, and sends the undo email. */
type DeletedAccount = { emailSent: boolean; deletedByAnother: boolean; leftGymIds: string[] };

/** Day 0, once the code is proved: the account is deleted, its sessions ended, the undo emailed. */
async function deleteProvedAccount(deps: UsersDeps, userId: string, email: string): Promise<DeletedAccount> {
  const row = { email };
  const invites = inviteSettings(deps.config);
  // Nobody is there to ask, so the sessions booked with a trainer who deletes their
  // account end without a box, by the clock every other removal reads.
  const at = deps.now?.() ?? new Date();
  let deleted: repo.DeletedUserRow | null;
  try {
    deleted = await repo.softDeleteUser(
      deps.sql,
      userId,
      invites === null ? null : emailHmac(invites.hmacKey, row.email),
      async (tx, gymId) => {
        await endLeaversBookings(tx, gymId, [userId], null);
      },
      async (tx, gymId) => endedAuditMeta(await endTrainersSessions(tx, gymId, userId, at)),
    );
  } catch (err) {
    // A gym made by them, or handed to them, since the check above.
    if (err instanceof repo.OwnsGymError) throw ownsGym(err.gyms);
    throw err;
  }
  // null = the row stopped being active between the profile read above and
  // this write (a second tap, or the website's Delete at the same instant): no
  // second undo email, and the screen says the other request's may be on its way.
  // A repeat DELETE from a deleted session never gets here — authenticate
  // and the active-only profile read both 401 first.
  if (deleted === null) return { emailSent: false, deletedByAnother: true, leftGymIds: [] };
  await revokeAllSessions(deps.sql, userId);
  // Memberships just closed = an entitlement change → bust (§4.1/§10 seam).
  await bustEntitlements(deps.redis, userId);
  const rawToken = await issueRestoreToken(deps.sql, userId);
  if (deleted.email !== null) {
    try {
      await deps.emailSender.sendAccountDeletionEmail(deleted.email, deleted.displayName, rawToken);
      return { emailSent: true, deletedByAnother: false, leftGymIds: deleted.leftGymIds };
    } catch (err) {
      // R3.10 (T3 2026-07-11 finding 5): provider errors routinely echo the
      // recipient address / message content — log the error CLASS only,
      // never the raw error object from the email path.
      deps.log.warn(
        {
          errName: err instanceof Error ? err.name : typeof err,
          event: "email.account_deletion.send_failed",
          userId,
        },
        "email send failed",
      );
      return { emailSent: false, deletedByAnother: false, leftGymIds: deleted.leftGymIds };
    }
  }
  // OAuth-only account without an email: no undo channel — log the event.
  deps.log.warn({ event: "account_deletion.no_email", userId }, "deletion without undo email");
  return { emailSent: false, deletedByAnother: false, leftGymIds: deleted.leftGymIds };
}

/** Undo (Part 4 §5.2): token consume and window check are BOTH enforced;
 *  every failure mode is the same uniform 400 — no oracle for token validity
 *  vs. window expiry vs. unknown account. */
export async function restoreAccount(deps: UsersDeps, rawToken: string): Promise<void> {
  const invalid = () => new UsersError(400, "invalid_token", "Invalid or expired restore token");
  const userId = await consumeRestoreToken(deps.sql, rawToken);
  if (userId === null) throw invalid();
  const restored = await repo.restoreUser(deps.sql, userId);
  if (!restored) throw invalid();
}
