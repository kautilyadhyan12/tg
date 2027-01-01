// P2.6a — users repo owns profile columns only. Body weight is not one of
// them: it lives only in the history (nutrition/repo.ts, RULINGS 2026-09-10),
// which this file reads through `currentWeightKg` and writes through
// `recordTypedWeight`. Until their modules exist (gyms: P3.10;
// notifications: P5), this file also owns gym_members close and
// push_tokens delete that Part 4 §5.2 Day 0 requires. Auth-owned tables
// (refresh_tokens, one_time_tokens) are NEVER touched here — the users
// service goes through auth's service interface (R7.1).
// Every query is keyed by the owning userId (R3.2).
import type { Sql, TransactionSql } from "postgres";
import { DPDP_RETENTION_DAYS } from "../../retention.js";
import { currentWeightKg, recordTypedWeight } from "../nutrition/repo.js";
import { CURRENT_PARENT_VERSION, SIGN_UP_NOTES_KEPT } from "./schemas.js";
import { underAgeOn, type AiPhotoUse, type AiPhotosResponse } from "@app/shared";
import { ageFacts, listUnder18Sql, listUnderSql, personToday, signerUnder18 } from "./age.js";
import type { PatchOnboardingRequest, UpdateProfileRequest } from "./schemas.js";

/** Reads that run both standalone and inside a tx. postgres.js's Sql and
 *  TransactionSql are siblings, not sub/supertypes — neither is assignable to
 *  the other — so a shared read helper must accept the union. Exported for the
 *  service's finish check, which runs inside `patchOnboarding`'s transaction. */
export type SqlOrTx = Sql | TransactionSql;

export interface ProfileRow {
  id: string;
  email: string | null;
  displayName: string;
  locale: string;
  units: string;
  timezone: string | null;
  weightKg: number | null;
  leaderboardOptOut: boolean;
  pushGymMessages: boolean;
  pushPlaces: boolean;
  pushComments: boolean;
  pushPayments: boolean;
  pushStreak: boolean;
  pushBadges: boolean;
  pushSummary: boolean;
  onboardingCompleted: boolean;
  signUpDisclaimerAgreed: boolean;
  dateOfBirth: string | null;
  under18: boolean;
  createdAt: Date;
}

interface ProfileDbRow {
  has_note: boolean;
  has_terms: boolean;
  has_privacy: boolean;
  has_parent: boolean;
  list_under_18: boolean;
  id: string;
  email: string | null;
  display_name: string;
  locale: string;
  units: string;
  timezone: string | null;
  leaderboard_opt_out: boolean;
  push_gym_messages: boolean;
  push_places: boolean;
  push_comments: boolean;
  push_payments: boolean;
  push_streak: boolean;
  push_badges: boolean;
  push_summary: boolean;
  onboarding_completed: boolean;
  date_of_birth: string | null;
  created_at: Date;
}

const toProfile = (r: ProfileDbRow, weightKg: number | null, start: { agreed: boolean; under18: boolean }): ProfileRow => ({
  id: r.id,
  email: r.email,
  displayName: r.display_name,
  locale: r.locale,
  units: r.units,
  timezone: r.timezone,
  weightKg,
  leaderboardOptOut: r.leaderboard_opt_out,
  pushGymMessages: r.push_gym_messages,
  pushPlaces: r.push_places,
  pushComments: r.push_comments,
  pushPayments: r.push_payments,
  pushStreak: r.push_streak,
  pushBadges: r.push_badges,
  pushSummary: r.push_summary,
  onboardingCompleted: r.onboarding_completed,
  signUpDisclaimerAgreed: start.agreed,
  dateOfBirth: r.date_of_birth,
  under18: start.under18,
  createdAt: r.created_at,
});

/** The one profile read. onboarding_completed lives on user_fitness_profiles
 *  (onboarding-storage card), so it arrives by LEFT JOIN and COALESCEs to false
 *  for a user who has not started onboarding — no row is the common case. The
 *  weight is the history's newest weight-bearing row, read fresh every time.
 *  Before you start's gate is read the same way (14e-i): a date of birth, and in the consent log,
 *  by THIS person, a tick on the fitness notice in today's words and an agreement to the
 *  Terms of Use and the Privacy Policy (any version), with a parent's agreement in today's words while their own
 *  date of birth makes them under 18. */
/** A consent row by the person of the query's `u`, for this purpose and version. */
function agreed(sql: SqlOrTx, purpose: string, version: string) {
  return sql`EXISTS (SELECT 1 FROM consent_log c WHERE c.user_id = u.id AND c.purpose = ${purpose} AND c.wording_version = ${version})`;
}

/** A consent row by the person of the query's `u` for this purpose, in one of these versions: the fitness notice of today
 *  or v5, which said more (43b). */
function agreedOneOf(sql: SqlOrTx, purpose: string, versions: readonly string[]) {
  return sql`EXISTS (SELECT 1 FROM consent_log c WHERE c.user_id = u.id AND c.purpose = ${purpose} AND c.wording_version = ANY(${[...versions]}))`;
}

/** A consent row by the person of the query's `u` for this purpose, in any version: a later date of the Terms or the
 *  Privacy Policy stops nobody who agreed to an earlier one (Kd, 2026-12-06; Terms 11.5, Privacy 15.3). */
function agreedAny(sql: SqlOrTx, purpose: string) {
  return sql`EXISTS (SELECT 1 FROM consent_log c WHERE c.user_id = u.id AND c.purpose = ${purpose})`;
}

async function selectProfile(sql: SqlOrTx, userId: string): Promise<ProfileRow | null> {
  const rows = await sql<ProfileDbRow[]>`
    SELECT u.id, u.email, u.display_name, u.locale, u.units, u.timezone,
           u.leaderboard_opt_out, u.push_gym_messages, u.push_places, u.push_comments, u.push_payments, u.push_streak, u.push_badges, u.push_summary, u.created_at,
           COALESCE(f.onboarding_completed, false) AS onboarding_completed,
           u.date_of_birth::text AS date_of_birth,
           ${listUnder18Sql(sql, null)} AS list_under_18,
           ${agreedOneOf(sql, "sign_up", SIGN_UP_NOTES_KEPT)} AS has_note,
           ${agreedAny(sql, "terms")} AS has_terms,
           ${agreedAny(sql, "privacy")} AS has_privacy,
           ${agreed(sql, "parent", CURRENT_PARENT_VERSION)} AS has_parent
    FROM users u
    LEFT JOIN user_fitness_profiles f ON f.user_id = u.id
    WHERE u.id = ${userId} AND u.status = 'active'`;
  const row = rows[0];
  if (row === undefined) return null;
  const facts = await ageFacts(sql, { dateOfBirth: row.date_of_birth, timezone: row.timezone, listUnder18: row.list_under_18 }, new Date());
  const agreedNow =
    row.date_of_birth !== null && row.has_note && row.has_terms && row.has_privacy && (!facts.ownUnder18 || row.has_parent);
  return toProfile(row, await currentWeightKg(sql, userId), { agreed: agreedNow, under18: facts.under18 });
}

export async function getProfile(sql: Sql, userId: string): Promise<ProfileRow | null> {
  return await selectProfile(sql, userId);
}

/** The account that uses this address (citext: any case), active or being deleted. */
export async function findAccountByEmail(sql: Sql, email: string): Promise<{ id: string; status: string } | null> {
  const rows = await sql<{ id: string; status: string }[]>`SELECT id, status FROM users WHERE email = ${email}`;
  return rows[0] ?? null;
}

/** Applies a profile PATCH. The users row is locked first — active-only, and
 *  a concurrent deletion waits — then the columns, then the weight as a row
 *  of the history (`recordTypedWeight`). NO KEY UPDATE for the reason
 *  `patchOnboarding` records: plain FOR UPDATE would make every foreign-key
 *  check on this person (a meal, a workout, a weigh-in) wait behind the save. */
/** What a gym shows of a person, and their time zone, as they were before a save: read under the save's own lock, so two
 *  saves at once each compare with what the other left. */
export interface ShownBefore {
  displayName: string;
  leaderboardOptOut: boolean;
  timezone: string | null;
}

export async function updateProfile(
  sql: Sql,
  userId: string,
  patch: UpdateProfileRequest,
  onBefore?: (before: ShownBefore) => void,
): Promise<ProfileRow | null> {
  return await sql.begin(async (tx) => {
    const prevRows = await tx<{ id: string; display_name: string; leaderboard_opt_out: boolean; push_badges: boolean; timezone: string | null }[]>`
      SELECT id, display_name, leaderboard_opt_out, push_badges, timezone FROM users
      WHERE id = ${userId} AND status = 'active' FOR NO KEY UPDATE`;
    const prev = prevRows[0];
    if (prev === undefined) return null;
    onBefore?.({ displayName: prev.display_name, leaderboardOptOut: prev.leaderboard_opt_out, timezone: prev.timezone });

    // Fixed field→column map; only keys PRESENT in the parsed patch are set.
    const cols: Record<string, string | number | boolean | null> = {};
    if (patch.displayName !== undefined) cols["display_name"] = patch.displayName;
    if (patch.locale !== undefined) cols["locale"] = patch.locale;
    if (patch.units !== undefined) cols["units"] = patch.units;
    if (patch.timezone !== undefined) cols["timezone"] = patch.timezone;
    if (patch.leaderboardOptOut !== undefined) cols["leaderboard_opt_out"] = patch.leaderboardOptOut;
    if (patch.pushGymMessages !== undefined) cols["push_gym_messages"] = patch.pushGymMessages;
    if (patch.pushPlaces !== undefined) cols["push_places"] = patch.pushPlaces;
    if (patch.pushComments !== undefined) cols["push_comments"] = patch.pushComments;
    if (patch.pushPayments !== undefined) cols["push_payments"] = patch.pushPayments;
    if (patch.pushStreak !== undefined) cols["push_streak"] = patch.pushStreak;
    if (patch.pushBadges !== undefined) cols["push_badges"] = patch.pushBadges;
    if (patch.pushSummary !== undefined) cols["push_summary"] = patch.pushSummary;

    if (Object.keys(cols).length > 0) {
      await tx`
        UPDATE users SET ${tx(cols)}
        WHERE id = ${userId} AND status = 'active'`;
    }
    // Badges switched off or on again: those not yet told are had, so switching on sends nothing earned while
    // it was off (19e-ii; 19d's rule for every kind).
    if (patch.pushBadges !== undefined && patch.pushBadges !== prev.push_badges) {
      await tx`UPDATE user_achievements SET told_at = now() WHERE user_id = ${userId} AND told_at IS NULL`;
    }
    // A typed weight is a row of the history, the only place weight lives
    // (nutrition/repo.ts recordTypedWeight).
    if (patch.weightKg !== undefined) await recordTypedWeight(tx, userId, patch.weightKg);

    // RETURNING cannot carry the joined onboarding_completed, so the row is
    // re-read through the one profile select — same tx, so it stays atomic.
    return await selectProfile(tx, userId);
  });
}

// ── onboarding / fitness profile (onboarding-storage card) ──────────────────

export interface FitnessProfileRow {
  gender: string | null;
  heightCm: number | null;
  targetWeightKg: number | null;
  fitnessLevel: string | null;
  fitnessGoals: string[];
  exerciseFrequency: number | null;
  availableEquipment: string[];
  trainingPlaces: string[];
  sessionDurationMin: number | null;
  preferredWorkoutTime: string | null;
  onboardingCompleted: boolean;
  // Onboarding v2 (migrations 0026, 0028 and 0030).
  weightGoal: string | null;
  pace: string | null;
  dayActivity: string | null;
  pushUpsMax: number | null;
  plankHoldSeconds: number | null;
  diet: string | null;
  mealsPerDay: number | null;
  updatedAt: Date;
  /** When this row was made: a setup started again begins a new row (14f: a note ticked before it is asked again). */
  createdAt: Date;
}

interface FitnessProfileDbRow {
  gender: string | null;
  height_cm: string | null; // numeric arrives as string
  target_weight_kg: string | null;
  fitness_level: string | null;
  fitness_goals: string[] | null;
  exercise_frequency: number | null;
  available_equipment: string[] | null;
  training_places: string[] | null;
  session_duration_min: number | null;
  preferred_workout_time: string | null;
  onboarding_completed: boolean;
  weight_goal: string | null;
  pace: string | null;
  day_activity: string | null;
  push_ups_max: number | null;
  plank_hold_seconds: number | null;
  diet: string | null;
  meals_per_day: number | null;
  updated_at: Date;
  created_at: Date;
}

const toFitnessProfile = (r: FitnessProfileDbRow): FitnessProfileRow => ({
  gender: r.gender,
  heightCm: r.height_cm === null ? null : Number(r.height_cm),
  targetWeightKg: r.target_weight_kg === null ? null : Number(r.target_weight_kg),
  fitnessLevel: r.fitness_level,
  fitnessGoals: r.fitness_goals ?? [],
  exerciseFrequency: r.exercise_frequency,
  availableEquipment: r.available_equipment ?? [],
  trainingPlaces: r.training_places ?? [],
  sessionDurationMin: r.session_duration_min,
  preferredWorkoutTime: r.preferred_workout_time,
  onboardingCompleted: r.onboarding_completed,
  weightGoal: r.weight_goal,
  pace: r.pace,
  dayActivity: r.day_activity,
  pushUpsMax: r.push_ups_max,
  plankHoldSeconds: r.plank_hold_seconds,
  diet: r.diet,
  mealsPerDay: r.meals_per_day,
  updatedAt: r.updated_at,
  createdAt: r.created_at,
});

/** The columns every fitness-profile read and RETURNING lists, in one place, so
 *  a column added to the row type cannot be silently missing from one of them
 *  (it would arrive `undefined` and map to `undefined`, not null). */
const FITNESS_PROFILE_COLUMNS = [
  "gender",
  "height_cm",
  "target_weight_kg",
  "fitness_level",
  "fitness_goals",
  "exercise_frequency",
  "available_equipment",
  "training_places",
  "session_duration_min",
  "preferred_workout_time",
  "onboarding_completed",
  "weight_goal",
  "pace",
  "day_activity",
  "push_ups_max",
  "plank_hold_seconds",
  "diet",
  "meals_per_day",
  "updated_at",
  "created_at",
] as const;

/** Null when the user has not started onboarding (no row) — the common case;
 *  the service turns that into the empty profile. Keyed on userId (R3.2).
 *  Accepts a transaction so the onboarding merge can read its own write. */
export async function getFitnessProfile(
  sql: SqlOrTx,
  userId: string,
): Promise<FitnessProfileRow | null> {
  const rows = await sql<FitnessProfileDbRow[]>`
    SELECT ${sql(FITNESS_PROFILE_COLUMNS)}
    FROM user_fitness_profiles WHERE user_id = ${userId}`;
  return rows[0] === undefined ? null : toFitnessProfile(rows[0]);
}

/** The person's date of birth, their age on their own day now (or at `at`), and the one under-18
 *  answer (users/age.ts). Keyed on userId; no status filter, as `getOnboarding` has none. */
export async function personAge(
  sql: SqlOrTx,
  userId: string,
  at: Date | null = null,
): Promise<{ dateOfBirth: string | null; age: number | null; under18: boolean }> {
  const rows = await sql<{ date_of_birth: string | null; timezone: string | null; list_under_18: boolean }[]>`
    SELECT u.date_of_birth::text AS date_of_birth, u.timezone, ${listUnder18Sql(sql, at === null ? null : at.toISOString())} AS list_under_18
    FROM users u WHERE u.id = ${userId}`;
  const row = rows[0];
  if (row === undefined) return { dateOfBirth: null, age: null, under18: false };
  const facts = await ageFacts(sql, { dateOfBirth: row.date_of_birth, timezone: row.timezone, listUnder18: row.list_under_18 }, at ?? new Date());
  return { dateOfBirth: row.date_of_birth, age: facts.age, under18: facts.under18 };
}

/** Those of these people who are under 18 by the same one answer. */
export async function peopleUnder18(sql: SqlOrTx, userIds: readonly string[], at: Date): Promise<Set<string>> {
  if (userIds.length === 0) return new Set();
  const rows = await sql<{ id: string; date_of_birth: string | null; timezone: string | null; list_under_18: boolean }[]>`
    SELECT u.id, u.date_of_birth::text AS date_of_birth, u.timezone, ${listUnder18Sql(sql, at.toISOString())} AS list_under_18
    FROM users u WHERE u.id = ANY (${[...userIds]}::uuid[])`;
  const under = new Set<string>();
  for (const row of rows) {
    if ((await ageFacts(sql, { dateOfBirth: row.date_of_birth, timezone: row.timezone, listUnder18: row.list_under_18 }, at)).under18) under.add(row.id);
  }
  return under;
}

/** Whether the person is younger than `years`, the app's age for a business's country (14e-ii, Join): by their own date
 *  of birth on their own day or on the business's day `businessToday`, or by the list of any business they are a live
 *  member of, each on its own day. The younger wins, as in the one under-18 answer. */
export async function personUnderAge(sql: SqlOrTx, userId: string, years: number, at: Date, businessToday: string): Promise<boolean> {
  const rows = await sql<{ date_of_birth: string | null; timezone: string | null; list_under: boolean }[]>`
    SELECT u.date_of_birth::text AS date_of_birth, u.timezone, ${listUnderSql(sql, at.toISOString(), years)} AS list_under
    FROM users u WHERE u.id = ${userId}`;
  const row = rows[0];
  if (row === undefined) return false;
  if (row.list_under) return true;
  const own = row.date_of_birth;
  if (own === null) return false;
  const ownToday = await personToday(sql, row.timezone, at);
  return underAgeOn(own, ownToday, years) || underAgeOn(own, businessToday, years);
}

/** Whether a parent or guardian signs a business's agreement for this person in the app (users/age.ts
 *  `signerUnder18`): their own answer at `at`, and the date of birth on the record it is for, on the
 *  business's day `today`. `userId` null: the record's alone. */
export async function signsUnder18(sql: SqlOrTx, userId: string | null, recordDateOfBirth: string | null, today: string, at: Date): Promise<boolean | null> {
  return (await signerOf(sql, userId, recordDateOfBirth, today, at)).minor;
}

/** The account whose own date of birth decided who signs, and that date as it was read: a signature is written only
 *  while the account still has it (14e-i-c: Settings can change it between the read and the write). */
export interface SignerRead {
  userId: string;
  dateOfBirth: string | null;
}

/** `signsUnder18`, with the account's own date of birth it read. */
export async function signerOf(
  sql: SqlOrTx,
  userId: string | null,
  recordDateOfBirth: string | null,
  today: string,
  at: Date,
): Promise<{ minor: boolean | null; read: SignerRead | null }> {
  if (userId === null) return { minor: signerUnder18(null, recordDateOfBirth, today), read: null };
  const person = await personAge(sql, userId, at);
  return { minor: signerUnder18(person, recordDateOfBirth, today), read: { userId, dateOfBirth: person.dateOfBirth } };
}

/** Somebody turned away (14e-i): the ticks they made before, on older words, go too. The consent log
 *  is kept after an adult's purge as proof of what they agreed to; for a person under the app's age
 *  nothing at all is kept. Only that person's rows, by id. */
export async function forgetTurnedAway(sql: Sql, userId: string): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`DELETE FROM consent_log WHERE user_id = ${userId}`;
    // A business's waiver signed alone by somebody under the app's age is no signature, and the purge would
    // otherwise keep it six years with the typed name.
    await tx`DELETE FROM gym_waiver_signatures WHERE user_id = ${userId}`;
    await tx`UPDATE users SET password_hash = NULL, hash_algo = NULL WHERE id = ${userId}`;
  });
}

/** Before you start, kept (14e-i): the date of birth, once, and a consent row for each tick, in one
 *  transaction with the users row held, so two presses at once keep one of each and a deletion waits.
 *  A date already kept is never changed: "date_differs" for another one. A consent already kept for
 *  that purpose and version is not kept twice. Null = not active. */
export async function keepStart(
  sql: Sql,
  userId: string,
  input: {
    dateOfBirth: string;
    /** The phone's zone, as the database knows it: kept where the account has none, so the day the app
     *  reads the age on afterwards is the day Before you start read it on. */
    timezone: string | null;
    consents: readonly { purpose: string; wordingVersion: string; wording: string; appVersion: string }[];
  },
): Promise<"kept" | "date_differs" | null> {
  return await sql.begin(async (tx) => {
    const rows = await tx<{ date_of_birth: string | null }[]>`
      SELECT date_of_birth::text AS date_of_birth FROM users
      WHERE id = ${userId} AND status = 'active' FOR NO KEY UPDATE`;
    const row = rows[0];
    if (row === undefined) return null;
    if (row.date_of_birth !== null && row.date_of_birth !== input.dateOfBirth) return "date_differs";
    if (row.date_of_birth === null) await tx`UPDATE users SET date_of_birth = ${input.dateOfBirth} WHERE id = ${userId}`;
    if (input.timezone !== null) await tx`UPDATE users SET timezone = ${input.timezone} WHERE id = ${userId} AND timezone IS NULL`;
    for (const c of input.consents) {
      await tx`
        INSERT INTO consent_log (user_id, purpose, wording_version, wording, app_version)
        SELECT ${userId}, ${c.purpose}, ${c.wordingVersion}, ${c.wording}, ${c.appVersion}
        WHERE NOT EXISTS (
          SELECT 1 FROM consent_log
          WHERE user_id = ${userId} AND purpose = ${c.purpose} AND wording_version = ${c.wordingVersion}
        )`;
    }
    return "kept";
  });
}

/** Settings' Change, kept (14e-i-c): the new date of birth, and the parent's agreement where it makes the person under 18,
 *  in one transaction with the users row held as Before you start holds it, so two changes at once queue and a deletion
 *  waits. `allowed` reads the date as it is under that lock: false, nothing is written ("refused"). The phone's zone is
 *  kept where the account has none, as Before you start keeps it. Null = not active. */
export async function changeDateOfBirth(
  sql: Sql,
  userId: string,
  input: {
    dateOfBirth: string;
    timezone: string | null;
    allowed: (before: string | null) => boolean;
    parent: { purpose: "parent"; wordingVersion: string; wording: string; appVersion: string } | null;
  },
): Promise<"saved" | "refused" | null> {
  return await sql.begin(async (tx) => {
    const rows = await tx<{ date_of_birth: string | null }[]>`
      SELECT date_of_birth::text AS date_of_birth FROM users
      WHERE id = ${userId} AND status = 'active' FOR NO KEY UPDATE`;
    const row = rows[0];
    if (row === undefined) return null;
    if (!input.allowed(row.date_of_birth)) return "refused";
    await tx`UPDATE users SET date_of_birth = ${input.dateOfBirth} WHERE id = ${userId}`;
    if (input.timezone !== null) await tx`UPDATE users SET timezone = ${input.timezone} WHERE id = ${userId} AND timezone IS NULL`;
    const c = input.parent;
    if (c !== null) {
      await tx`
        INSERT INTO consent_log (user_id, purpose, wording_version, wording, app_version)
        SELECT ${userId}, ${c.purpose}, ${c.wordingVersion}, ${c.wording}, ${c.appVersion}
        WHERE NOT EXISTS (
          SELECT 1 FROM consent_log
          WHERE user_id = ${userId} AND purpose = ${c.purpose} AND wording_version = ${c.wordingVersion}
        )`;
    }
    return "saved";
  });
}

/** Full-document upsert (PUT semantics): an absent field is written as NULL, so
 *  the same body twice yields the same row — idempotent by construction (R3.5),
 *  which is why no Idempotency-Key is needed here.
 *
 *  One transaction, the users row locked first — active-only, as
 *  `patchOnboarding` and `deleteOnboarding` take it and for their reasons, so
 *  the three writers of this row queue on one lock and a concurrent deletion
 *  waits. The FK guarantees the user EXISTS but says nothing about status,
 *  since §5.2 soft-deletes. Null = not active.
 *
 *  `verify` sees the answers as saved, the transaction, and whether setup was
 *  ALREADY finished before this save (read under that lock, so a reset cannot
 *  slip between the read and the write). It throws to refuse the save, and
 *  then nothing of it is written — the service's finish check (4b-ii).
 *
 *  THE ANSWERS ONLY THE SCREENS ASK ARE LEFT ALONE — the pace, the day,
 *  push-ups and plank (0026): this is Settings' route, which has no way to
 *  ask them, so writing NULL over them would throw away an answer this form
 *  never offered. "Full document" means the fields THIS contract carries;
 *  `patchOnboarding` below owns the rest. Screen 1's two questions are among
 *  the fields it carries (4a-iv gave Settings the same two), so a change here
 *  takes effect at once with nothing to keep in step (Kd, 2026-09-11: "it
 *  should automatically update according to change"). */
export async function upsertFitnessProfile(
  sql: Sql,
  userId: string,
  input: FitnessProfileWrite,
  verify?: (saved: OnboardingRow, tx: SqlOrTx, wasCompleted: boolean) => Promise<void> | void,
): Promise<FitnessProfileRow | null> {
  return await sql.begin(async (tx) => {
    const active = await tx<{ id: string }[]>`
      SELECT id FROM users WHERE id = ${userId} AND status = 'active' FOR NO KEY UPDATE`;
    if (active[0] === undefined) return null;
    const before = await tx<{ onboarding_completed: boolean }[]>`
      SELECT onboarding_completed FROM user_fitness_profiles WHERE user_id = ${userId}`;

    const rows = await tx<FitnessProfileDbRow[]>`
      INSERT INTO user_fitness_profiles
        (user_id, gender, height_cm, target_weight_kg, fitness_level,
         fitness_goals, weight_goal, exercise_frequency, available_equipment, training_places,
         session_duration_min, preferred_workout_time, diet, meals_per_day,
         onboarding_completed, updated_at)
      SELECT u.id, ${input.gender}, ${input.heightCm},
             ${input.targetWeightKg}, ${input.fitnessLevel}, ${input.fitnessGoals},
             ${input.weightGoal}, ${input.exerciseFrequency}, ${input.availableEquipment}, ${input.trainingPlaces},
             ${input.sessionDurationMin}, ${input.preferredWorkoutTime},
             ${input.diet}, ${input.mealsPerDay},
             ${input.onboardingCompleted}, now()
      FROM users u WHERE u.id = ${userId} AND u.status = 'active'
      ON CONFLICT (user_id) DO UPDATE SET
        gender = EXCLUDED.gender,
        height_cm = EXCLUDED.height_cm,
        target_weight_kg = EXCLUDED.target_weight_kg,
        fitness_level = EXCLUDED.fitness_level,
        fitness_goals = EXCLUDED.fitness_goals,
        weight_goal = EXCLUDED.weight_goal,
        exercise_frequency = EXCLUDED.exercise_frequency,
        available_equipment = EXCLUDED.available_equipment,
        training_places = COALESCE(EXCLUDED.training_places, user_fitness_profiles.training_places),
        session_duration_min = EXCLUDED.session_duration_min,
        preferred_workout_time = EXCLUDED.preferred_workout_time,
        diet = EXCLUDED.diet,
        meals_per_day = EXCLUDED.meals_per_day,
        onboarding_completed = EXCLUDED.onboarding_completed,
        updated_at = now()
      RETURNING ${tx(FITNESS_PROFILE_COLUMNS)}`;
    const row = rows[0];
    if (row === undefined) return null;
    // A check that throws here rolls the whole save back.
    await verify?.(await getOnboarding(tx, userId), tx, before[0]?.onboarding_completed === true);
    return toFitnessProfile(row);
  });
}

/** The write shape the repo accepts: every field resolved to a value or NULL by
 *  the service, so the repo never re-implements PUT's absent→NULL rule. */
export interface FitnessProfileWrite {
  gender: string | null;
  heightCm: number | null;
  targetWeightKg: number | null;
  fitnessLevel: string | null;
  fitnessGoals: string[];
  weightGoal: string | null;
  exerciseFrequency: number | null;
  availableEquipment: string[];
  /** NULL keeps what is stored: a save from a screen that does not ask it (a browser tab older
   *  than the question) never clears the places a person picked. */
  trainingPlaces: string[] | null;
  sessionDurationMin: number | null;
  preferredWorkoutTime: string | null;
  diet: string | null;
  mealsPerDay: number | null;
  onboardingCompleted: boolean;
}

// ── onboarding v2: save as you go (ROADMAP Stage 1 item 4a) ─────────────────

/** The two rows one screen's answers can touch, read back after the write. */
export interface OnboardingRow {
  /** Null until the person has saved at least one profile answer. */
  profile: FitnessProfileRow | null;
  /** The history's newest weight-bearing row — screen 2 asks it, and it is
   *  saved as a row of that history (RULINGS 2026-09-10). */
  weightKg: number | null;
  /** users.timezone — the fallback for a client that sent none (service). */
  timezone: string | null;
  /** users.display_name — what the app calls the person; screen 2 asks it. */
  displayName: string;
  /** From the date of birth on the person's own day (users/age.ts). */
  age: number | null;
  /** The one under-18 answer: the date of birth, or a business's list. */
  under18: boolean;
}

/** Reads the answers. Keyed on userId; no status filter for the same reason
 *  `getSyncContext` has none — every caller is behind `authenticate`, so the
 *  account row exists, and its absence fails loud rather than inventing a name. */
export async function getOnboarding(sql: SqlOrTx, userId: string): Promise<OnboardingRow> {
  const profile = await getFitnessProfile(sql, userId);
  const rows = await sql<{ timezone: string | null; display_name: string }[]>`
    SELECT timezone, display_name FROM users WHERE id = ${userId}`;
  const account = rows[0];
  if (account === undefined) throw new Error("getOnboarding: no users row for an authenticated caller");
  const person = await personAge(sql, userId);
  return {
    profile,
    weightKg: await currentWeightKg(sql, userId),
    timezone: account.timezone,
    displayName: account.display_name,
    age: person.age,
    under18: person.under18,
  };
}

/** PATCH semantics, one transaction: a key PRESENT in the parsed body is
 *  written (an explicit null clears the answer), a key ABSENT is left alone.
 *  The profile row and the body weight move together, so a screen can never
 *  half-save.
 *
 *  Two statements rather than one `INSERT … ON CONFLICT DO UPDATE`, because the
 *  column list VARIES with the screen: the upsert form has to name every column
 *  and would write NULL over the answers this screen never asked about — the
 *  exact opposite of what saving as you go means. The row is created empty
 *  first (every column on this table is nullable by design), then only this
 *  screen's columns are set.
 *
 *  Active-only, and this one cannot use the INSERT…SELECT trick: an EXISTING
 *  profile row would still be updatable by a soft-deleted account. The users
 *  row is locked first instead, which both proves the account is active and
 *  blocks a concurrent deletion (itself an UPDATE of that row) for the rest of
 *  the transaction. Null = not active.
 *
 *  NO KEY, and that word is load-bearing. Every insert that points at this
 *  person — a meal, a workout, a weigh-in, the health answer — checks its
 *  foreign key with FOR KEY SHARE on the users row, and plain FOR UPDATE is the
 *  one mode that conflicts with it: each of those would wait behind this save,
 *  and one already holding a row this save wants would deadlock (40P01, and a
 *  500 on a save that was perfectly fine). FOR NO KEY UPDATE still excludes
 *  every other writer of this row and the deletion, and lets those checks
 *  through. The v1 upsert above takes the users row the same way, first, so
 *  the two routes queue rather than cross. Pinned by a test that holds exactly
 *  that key-share lock.
 *
 *  `verify` sees the answers as saved, before the commit, and the transaction
 *  they were saved in — so a check can read a row this one does not touch (the
 *  health screening, which finishing setup needs, 4b-i) and still see the same
 *  moment. It throws to refuse the save, and then nothing of it is written. */
export async function patchOnboarding(
  sql: Sql,
  userId: string,
  patch: PatchOnboardingRequest,
  verify?: (saved: OnboardingRow, tx: SqlOrTx) => Promise<void> | void,
): Promise<OnboardingRow | null> {
  return await sql.begin(async (tx) => {
    const active = await tx<{ id: string }[]>`
      SELECT id FROM users WHERE id = ${userId} AND status = 'active' FOR NO KEY UPDATE`;
    if (active[0] === undefined) return null;

    // The name lives on the account row this transaction already holds.
    if (patch.displayName !== undefined) {
      await tx`
        UPDATE users SET display_name = ${patch.displayName}
        WHERE id = ${userId} AND status = 'active'`;
    }

    // Fixed field→column map. `trainingDays` and `sessionMinutes` are the
    // screens' words for columns 0006 already owns — renamed on this surface,
    // never duplicated in the table (migration 0026's note). Screen 1's two
    // answers are two columns, each written only when it is sent, so ticking a
    // goal never touches the weight choice, nor the other way round.
    const cols: Record<string, string | number | boolean | null | string[]> = {};
    if (patch.weightGoal !== undefined) cols["weight_goal"] = patch.weightGoal;
    if (patch.fitnessGoals !== undefined) cols["fitness_goals"] = patch.fitnessGoals;
    if (patch.gender !== undefined) cols["gender"] = patch.gender;
    if (patch.heightCm !== undefined) cols["height_cm"] = patch.heightCm;
    if (patch.targetWeightKg !== undefined) cols["target_weight_kg"] = patch.targetWeightKg;
    if (patch.pace !== undefined) cols["pace"] = patch.pace;
    if (patch.dayActivity !== undefined) cols["day_activity"] = patch.dayActivity;
    if (patch.fitnessLevel !== undefined) cols["fitness_level"] = patch.fitnessLevel;
    if (patch.pushUpsMax !== undefined) cols["push_ups_max"] = patch.pushUpsMax;
    if (patch.plankHoldSeconds !== undefined) cols["plank_hold_seconds"] = patch.plankHoldSeconds;
    if (patch.trainingDays !== undefined) cols["exercise_frequency"] = patch.trainingDays;
    if (patch.sessionMinutes !== undefined) cols["session_duration_min"] = patch.sessionMinutes;
    if (patch.availableEquipment !== undefined) cols["available_equipment"] = patch.availableEquipment;
    if (patch.trainingPlaces !== undefined) cols["training_places"] = patch.trainingPlaces;
    if (patch.diet !== undefined) cols["diet"] = patch.diet;
    if (patch.mealsPerDay !== undefined) cols["meals_per_day"] = patch.mealsPerDay;
    if (patch.onboardingCompleted !== undefined) cols["onboarding_completed"] = patch.onboardingCompleted;

    if (Object.keys(cols).length > 0) {
      await tx`
        INSERT INTO user_fitness_profiles (user_id) VALUES (${userId})
        ON CONFLICT (user_id) DO NOTHING`;
      await tx`
        UPDATE user_fitness_profiles SET ${tx(cols)}, updated_at = now()
        WHERE user_id = ${userId}`;
    }
    // Screen 2's weight is a row of the history, the only place weight lives
    // (nutrition/repo.ts recordTypedWeight).
    if (patch.weightKg !== undefined) await recordTypedWeight(tx, userId, patch.weightKg);
    const saved = await getOnboarding(tx, userId);
    // A check that throws here rolls the whole save back, so a refused save
    // writes nothing at all.
    await verify?.(saved, tx);
    return saved;
  });
}

/** "Reset onboarding" (RULINGS 2026-07-20: it wipes every answer): the
 *  profile row goes, and every answer on it with it, the ones only the screens
 *  ask included; with no row, the gate reads "not finished".
 *
 *  THE HEALTH ANSWER GOES WITH IT (4b-i), in its own table: the wizard asks the
 *  question again on screen 8, and finishing is refused until it is answered,
 *  so a reset can no longer leave a yes holding the calorie cut with no screen
 *  to answer it on — the reason 4a-iv had to keep it. Both rows go in ONE
 *  transaction, so a reset can never clear one and keep the other.
 *
 *  The consent log is NOT touched: it is append-only proof of a tap that did
 *  happen (RULINGS 2026-09-09, kept six years past deletion), and a reset is
 *  not a claim that the tap never happened.
 *
 *  What is not an answer stays: the name is the account's, and the weight is
 *  the weigh-in history's (RULINGS 2026-09-10).
 *
 *  Active-only, with the users row locked first, as `patchOnboarding` takes it
 *  and for its reasons: a concurrent deletion waits, and NO KEY lets every
 *  foreign-key check on this person through. Null = not active. Deleting a row that
 *  is not there is a quiet success, so a second reset answers as the first. */
export async function deleteOnboarding(sql: Sql, userId: string): Promise<OnboardingRow | null> {
  return await sql.begin(async (tx) => {
    const active = await tx<{ id: string }[]>`
      SELECT id FROM users WHERE id = ${userId} AND status = 'active' FOR NO KEY UPDATE`;
    if (active[0] === undefined) return null;
    await tx`DELETE FROM user_fitness_profiles WHERE user_id = ${userId}`;
    await tx`DELETE FROM user_health_screenings WHERE user_id = ${userId}`;
    return await getOnboarding(tx, userId);
  });
}

// ── health screening (ROADMAP Stage 1 item 3b) ──────────────────────────────

export interface HealthScreeningRow {
  hasCondition: boolean;
  checkFirst: string | null;
  updatedAt: Date;
}

interface HealthScreeningDbRow {
  has_condition: boolean;
  check_first: string | null;
  updated_at: Date;
}

const toHealthScreening = (r: HealthScreeningDbRow): HealthScreeningRow => ({
  hasCondition: r.has_condition,
  checkFirst: r.check_first,
  updatedAt: r.updated_at,
});

/** Null until the health screen has been saved once — the common case before
 *  onboarding; the service turns that into the unanswered shape. Keyed on userId. */
export async function getHealthScreening(sql: SqlOrTx, userId: string): Promise<HealthScreeningRow | null> {
  const rows = await sql<HealthScreeningDbRow[]>`
    SELECT has_condition, check_first, updated_at
    FROM user_health_screenings WHERE user_id = ${userId}`;
  return rows[0] === undefined ? null : toHealthScreening(rows[0]);
}

/** Full replace (PUT), idempotent by construction like the fitness profile,
 *  and active-only the same way: INSERT…SELECT from users, so a deleted user's
 *  write inserts nothing and returns null. The two CHECKs on the table refuse
 *  a contradiction the schema already refused at the boundary. */
export async function upsertHealthScreening(
  sql: Sql,
  userId: string,
  input: { hasCondition: boolean; checkFirst: string | null },
): Promise<HealthScreeningRow | null> {
  const rows = await sql<HealthScreeningDbRow[]>`
    INSERT INTO user_health_screenings (user_id, has_condition, check_first, updated_at)
    SELECT u.id, ${input.hasCondition}, ${input.checkFirst}, now()
    FROM users u WHERE u.id = ${userId} AND u.status = 'active'
    ON CONFLICT (user_id) DO UPDATE SET
      has_condition = EXCLUDED.has_condition,
      check_first = EXCLUDED.check_first,
      updated_at = now()
    RETURNING has_condition, check_first, updated_at`;
  return rows[0] === undefined ? null : toHealthScreening(rows[0]);
}

// ── the consent log ─────────────────────────────────────────────────────────

export interface ConsentRow {
  id: string;
  purpose: string;
  wordingVersion: string;
  wording: string;
  appVersion: string;
  recordedAt: Date;
}

interface ConsentDbRow {
  id: string;
  purpose: string;
  wording_version: string;
  wording: string;
  app_version: string;
  recorded_at: Date;
}

const toConsent = (r: ConsentDbRow): ConsentRow => ({
  id: r.id,
  purpose: r.purpose,
  wordingVersion: r.wording_version,
  wording: r.wording,
  appVersion: r.app_version,
  recordedAt: r.recorded_at,
});

/** Append one tap. Active-only by the same INSERT…SELECT; the wording is the
 *  text the SERVICE looked up for the named version — the row holds it verbatim
 *  so a later edit to the words in code cannot change what was agreed to. */
export async function insertConsent(
  sql: Sql,
  userId: string,
  input: { purpose: string; wordingVersion: string; wording: string; appVersion: string },
): Promise<ConsentRow | null> {
  const rows = await sql<ConsentDbRow[]>`
    INSERT INTO consent_log (user_id, purpose, wording_version, wording, app_version)
    SELECT u.id, ${input.purpose}, ${input.wordingVersion}, ${input.wording}, ${input.appVersion}
    FROM users u WHERE u.id = ${userId} AND u.status = 'active'
    RETURNING id, purpose, wording_version, wording, app_version, recorded_at`;
  return rows[0] === undefined ? null : toConsent(rows[0]);
}

/** Which uses of their photos by OpenAI the person agrees to now (41n): none for an account that is not active. Every photo is
 *  asked this before it is sent. */
export async function aiPhotosAllowed(sql: SqlOrTx, userId: string): Promise<AiPhotosResponse> {
  const [row] = await sql<{ food: boolean; community: boolean }[]>`
    SELECT ai_food_photos_allowed AS food, ai_community_photos_allowed AS community FROM users WHERE id = ${userId} AND status = 'active'`;
  return { food: row?.food === true, community: row?.community === true };
}

/** One use agreed to or turned off, and the row that says so, in one step with the users row held, so the same press sent
 *  twice, or two at once, change and record it once. Both answers as they then are; null = not active. */
export async function setAiPhotos(
  sql: Sql,
  userId: string,
  use: AiPhotoUse,
  allowed: boolean,
  record: { wordingVersion: string; wording: string; appVersion: string },
): Promise<AiPhotosResponse | null> {
  return await sql.begin(async (tx) => {
    const [held] = await tx`SELECT 1 FROM users WHERE id = ${userId} AND status = 'active' FOR NO KEY UPDATE`;
    if (held === undefined) return null;
    const was = await aiPhotosAllowed(tx, userId);
    if (was[use] === allowed) return was;
    const now = { ...was, [use]: allowed };
    await tx`UPDATE users SET ai_food_photos_allowed = ${now.food}, ai_community_photos_allowed = ${now.community} WHERE id = ${userId}`;
    // The moment it was changed, not when a step that waited its turn began: the record reads in order.
    await tx`
      INSERT INTO consent_log (user_id, purpose, wording_version, wording, app_version, recorded_at)
      VALUES (${userId}, ${`ai_${use}${allowed ? "" : "_off"}`}, ${record.wordingVersion}, ${record.wording}, ${record.appVersion}, clock_timestamp())`;
    return now;
  });
}

/** The person's own consents, newest first, bounded (a tap is rare; the cap
 *  only keeps a runaway client from making this read unbounded) — with the
 *  count of ALL their rows, so the caller can say when the list is short. */
export async function listConsents(
  sql: Sql,
  userId: string,
  limit: number,
): Promise<{ rows: ConsentRow[]; total: number }> {
  const rows = await sql<ConsentDbRow[]>`
    SELECT id, purpose, wording_version, wording, app_version, recorded_at
    FROM consent_log WHERE user_id = ${userId}
    ORDER BY recorded_at DESC, id DESC
    LIMIT ${limit}`;
  const counted = await sql<{ n: number }[]>`
    SELECT count(*)::int AS n FROM consent_log WHERE user_id = ${userId}`;
  return { rows: rows.map(toConsent), total: counted[0]?.n ?? 0 };
}

export interface UserSyncContext {
  weightKg: number | null;
  timezone: string | null;
  displayName: string;
  units: string;
}

/** Weight (2B §2.2 calorie lever) + timezone (Part 7 §3.1 day-bucketing) for
 *  the workouts/gamification sync path; displayName/units feed the coach
 *  prompt (P2.5b GAP-1 — only stored fields). No status filter: callers are
 *  behind authenticate (active-only), and reads must not flap mid-request. */
export async function getSyncContext(sql: SqlOrTx, userId: string): Promise<UserSyncContext> {
  const rows = await sql<{ timezone: string | null; display_name: string; units: string }[]>`
    SELECT timezone, display_name, units FROM users WHERE id = ${userId}`;
  const r = rows[0];
  return {
    weightKg: await currentWeightKg(sql, userId),
    timezone: r?.timezone ?? null,
    displayName: r?.display_name ?? "",
    units: r?.units ?? "metric",
  };
}

/** An open gym whose own owner this person is (19b-ii; Kd, 2026-11-04). A co-owner's gym is not
 *  theirs, and a gym that is archived has nobody left to run. */
export interface OwnedGym {
  id: string;
  name: string;
}

/** The open gyms this person owns: an account that owns one is not deleted until it is handed
 *  over, so no gym is left with nobody able to run it. */
export async function openGymsOwnedBy(sql: SqlOrTx, userId: string): Promise<OwnedGym[]> {
  return await sql<OwnedGym[]>`
    SELECT id, name FROM gyms WHERE owner_user_id = ${userId} AND status = 'active' ORDER BY name, id`;
}

/** Thrown inside the deletion's transaction, so nothing of it is kept. */
export class OwnsGymError extends Error {
  readonly gyms: OwnedGym[];
  constructor(gyms: OwnedGym[]) {
    super("the account owns a gym");
    this.name = "OwnsGymError";
    this.gyms = gyms;
  }
}

export interface DeletedUserRow {
  email: string | null;
  displayName: string;
  /** The gyms whose membership this deletion ended. */
  leftGymIds: string[];
}

/** Part 4 §5.2 Day 0, users-owned part, one transaction: soft-delete the row,
 *  close memberships, end staff access (not at a gym they own), delete push tokens, owe Apple its sign-in's forget
 *  (41k-i). Refresh-token revocation is the
 *  auth module's (service call, in users/service.ts). Returns null when the
 *  user was not active (already deleted → idempotent no-op). Throws `OwnsGymError`, and
 *  changes nothing, when the person owns an open gym (19b-ii). */
export async function softDeleteUser(
  sql: Sql,
  userId: string,
  /** The HMAC the account's address is invited under, or null while invitations are
   *  switched off. */
  inviteHmac: string | null = null,
  /** What else ends at a gym the person has just left: their coming class bookings
   *  (17c-ii-a). Called once a gym, inside this transaction, with that gym's row held. */
  leftGym?: (tx: TransactionSql, gymId: string) => Promise<void>,
  /** What else ends at a gym whose staff the person has just left: the personal training
   *  booked with them (17e-iv-b). Called once a gym, inside this transaction, with that
   *  gym's row held; what it answers goes on that gym's audit row. */
  leftStaff?: (tx: TransactionSql, gymId: string) => Promise<Record<string, string>>,
): Promise<DeletedUserRow | null> {
  return await sql.begin(async (tx) => {
    // The person's gyms, each gym's row held before anything else and in one order:
    // every write on a gym's members, bookings and sessions holds that row first, so a
    // booking being made at this instant lands before this or waits for it.
    const held = new Set<string>();
    if (leftGym !== undefined || leftStaff !== undefined) {
      const gyms = await tx<{ id: string }[]>`
        SELECT g.id FROM gyms g
        WHERE g.id IN (SELECT gym_id FROM gym_members WHERE user_id = ${userId} AND removed_at IS NULL)
           OR g.id IN (SELECT gym_id FROM gym_staff WHERE user_id = ${userId})
        ORDER BY g.id
        FOR UPDATE OF g`;
      for (const gym of gyms) held.add(gym.id);
    }
    const rows = await tx<{ email: string | null; display_name: string }[]>`
      UPDATE users SET status = 'deleted', deleted_at = now()
      WHERE id = ${userId} AND status = 'active'
      RETURNING email, display_name`;
    const row = rows[0];
    if (row === undefined) return null;
    // 19b-ii: asked with the account's row held, so a gym made by them or handed to them in this
    // instant is seen here, or waits for this and then finds the account deleted (orgs repo
    // `createOrgAttempt`; a hand-over's Accept holds the gym's row, held above too).
    const owned = await openGymsOwnedBy(tx, userId);
    if (owned.length > 0) throw new OwnsGymError(owned);
    // T3 L-4 — THE ORDER OF THESE TWO STATEMENTS IS LOAD-BEARING AND WAS
    // BACKWARDS. The join card decides lock order ONCE — application, then
    // gym_members — because `confirmApplication` locks the application row and
    // then inserts a membership whose `ON CONFLICT` waits on any uncommitted
    // conflicting tuple. This transaction is a THIRD writer of the same two
    // rows and took them the other way round, so for a person holding both a
    // live membership and a pending application in one gym the two could form
    // a cycle and Postgres would abort one with 40P01 — a 500 for whoever
    // lost. Cancelling applications FIRST puts every writer on one order.
    // **The cycle itself is UNREPRODUCED** (it needs two transactions
    // interleaved at one statement); what IS verified is the premise — the two
    // orders differed, and now they do not. Two lines, strictly safer.
    //
    // Kd ruling :11072 added the waiting room, and this is its Day-0 half:
    // without it a deleted person's NAME sits in a gym's confirm queue for two
    // weeks, and a front-desk tap could make them a member of a gym they left
    // the product to get away from. Not a widening of §5.2's delete list — it
    // is the membership close §5.2 already mandates, applied to the row that
    // stands in for a membership.
    await tx`
      UPDATE gym_join_applications
      SET status = 'cancelled', decided_at = now()
      WHERE user_id = ${userId} AND status = 'pending'`;
    // Part 4 §5.2's Day-0 membership close, and the reason BOTH of these are
    // written inline rather than called from the orgs repo: R7.1 forbids
    // reaching into another module's repo, and the DPDP cascade is
    // cross-cutting by nature — which is why this statement has always been
    // inline. The orgs repo's own header claim to be "the ONLY file that
    // touches" these tables was already false because of it; that sentence is
    // corrected there rather than left to read as a rule these two break.
    const closed = await tx<{ gym_id: string }[]>`
      UPDATE gym_members SET removed_at = now()
      WHERE user_id = ${userId} AND removed_at IS NULL
      RETURNING gym_id`;
    // A gym joined in the instant after the rows above were held has no booking yet.
    for (const { gym_id } of closed) {
      if (held.has(gym_id)) await leftGym?.(tx, gym_id);
    }
    // RULINGS 2026-09-23, gap B: the invitations this account used to join the gyms it
    // has just left wait again, so the account restored, or a new one proved at the same
    // address, can tap Join. Only those gyms: an invitation staff withdrew stays
    // withdrawn, and one whose membership had already ended is not this deletion's.
    // Inline for the reason the statement above is.
    if (inviteHmac !== null && closed.length > 0) {
      await tx`
        UPDATE gym_invites
        SET state = 'pending', answered_at = NULL, waiting_since = NULL, not_me_at = NULL
        WHERE email_hmac = ${inviteHmac} AND state = 'accepted'
          AND gym_id = ANY(${closed.map((row) => row.gym_id)}::uuid[])`;
    }
    // ROADMAP 4a-ii: deleting an account ends what it may do at any gym, so a restore
    // gives back the account and not the console. A gym the person OWNS keeps its owner
    // (the gym would otherwise be left with nobody able to run it). Inline for the reason
    // the membership close is.
    const endedStaff = await tx<{ gym_id: string; role: string }[]>`
      DELETE FROM gym_staff s
      WHERE s.user_id = ${userId}
        AND NOT EXISTS (SELECT 1 FROM gyms g WHERE g.id = s.gym_id AND g.owner_user_id = s.user_id)
      RETURNING s.gym_id, s.role`;
    for (const ended of endedStaff) {
      // A gym whose staff they joined in the instant after the rows above were held almost
      // certainly has no session booked with them yet. Its row is not held, so its sessions
      // are not touched here, and the audit row says so.
      const sessions: Record<string, string> = held.has(ended.gym_id)
        ? ((await leftStaff?.(tx, ended.gym_id)) ?? {})
        : leftStaff === undefined
          ? {}
          : { ptSessionsNotRead: "gym_not_held" };
      await tx`
        INSERT INTO audit_log (actor_user_id, gym_id, action, target_type, target_id, meta)
        VALUES (${userId}, ${ended.gym_id}, 'org.staff_removed', 'gym_staff', ${userId},
                ${tx.json({ role: ended.role, removedWith: "account_deleted", ...sessions })})`;
    }
    await tx`DELETE FROM push_tokens WHERE user_id = ${userId}`;
    // Sign in with Apple (41k-i): Apple is told to forget the account's Apple sign-in, as Apple asks of an app that offers
    // it. The link stays for the undo days, so a restored account signs in by it again (Apple asks the person once more);
    // only its token goes, owed to Apple for the worker to send. Read under lock after the account's own row, so a sign-in
    // keeping a token at this instant is seen here, or finds the account deleted and owes it itself (auth repo
    // `keepAppleToken`). Inline for the reason the membership close is.
    const appleTokens = await tx<{ sealed: string }[]>`
      SELECT sealed_refresh_token AS sealed FROM auth_identities
      WHERE user_id = ${userId} AND sealed_refresh_token IS NOT NULL
      FOR UPDATE`;
    if (appleTokens.length > 0) {
      await tx`
        INSERT INTO sign_in_revokes (provider, sealed_token)
        SELECT 'apple', token FROM unnest(${appleTokens.map((t) => t.sealed)}::text[]) AS t(token)`;
      await tx`UPDATE auth_identities SET sealed_refresh_token = NULL, token_at = NULL WHERE user_id = ${userId} AND sealed_refresh_token IS NOT NULL`;
    }
    return { email: row.email, displayName: row.display_name, leftGymIds: closed.map((c) => c.gym_id) };
  });
}

/** Undo inside the §5.2 window (Part 4 §5.2): only a soft-deleted row whose
 *  deleted_at is younger than the retention window flips back. The window is
 *  enforced HERE as well as by the token TTL — belt and braces. Gym
 *  memberships closed at Day 0 deliberately STAY closed — auto-reopen could
 *  exceed seat caps (DECISIONS 2026-07-11, T3 finding 4). The person taps Join
 *  on the invitation Day 0 put back to waiting (RULINGS 2026-09-23, gap B).
 *  The window comes from src/retention.ts so the undo window, the restore
 *  token's TTL, the user-facing copy and the Day-14 purge can never disagree
 *  — an interval literal cannot be parameterised, hence the multiplication. */
export async function restoreUser(sql: Sql, userId: string): Promise<boolean> {
  const rows = await sql<{ id: string }[]>`
    UPDATE users SET status = 'active', deleted_at = NULL
    WHERE id = ${userId} AND status = 'deleted'
      AND deleted_at > now() - (${DPDP_RETENTION_DAYS} * interval '1 day')
    RETURNING id`;
  return rows.length > 0;
}

/** A reviewers' account that its reviewer deleted, put back as it was, for the next one (`tools/reviewers-again.ts`; only ever
 *  handed an address the server's settings name). Unlike a person's own undo it gives back the membership the deletion ended,
 *  told by its instant, the deletion's own; the invitation the deletion set waiting reads accepted again. */
export async function bringReviewerBack(sql: Sql, email: string, inviteHmac: string | null): Promise<"back" | "active" | "gone" | "none"> {
  return await sql.begin(async (tx) => {
    const row = (
      await tx<{ id: string; status: string; in_time: boolean }[]>`
        SELECT id, status, coalesce(deleted_at > now() - (${DPDP_RETENTION_DAYS} * interval '1 day'), false) AS in_time
        FROM users WHERE email = ${email} FOR UPDATE`
    )[0];
    if (row === undefined) return "none";
    if (row.status === "active") return "active";
    if (!row.in_time) return "gone";
    const back = await tx<{ gym_id: string }[]>`
      UPDATE gym_members m SET removed_at = NULL
      FROM users u
      WHERE u.id = ${row.id} AND m.user_id = u.id AND m.removed_at = u.deleted_at
      RETURNING m.gym_id`;
    if (inviteHmac !== null && back.length > 0) {
      await tx`
        UPDATE gym_invites SET state = 'accepted', answered_at = now(), waiting_since = NULL
        WHERE email_hmac = ${inviteHmac} AND state = 'pending' AND gym_id = ANY(${back.map((one) => one.gym_id)}::uuid[])`;
    }
    await tx`UPDATE users SET status = 'active', deleted_at = NULL WHERE id = ${row.id}`;
    return "back";
  });
}

// ── The note to an old address after Change email, with its Undo link (item 19's two extra passes) ──

export interface DueEmailChangedNote {
  /** The change's id: its Undo link is worked out from it. */
  id: string;
  oldEmail: string;
  newEmail: string;
  /** Tries so far, this one counted. */
  tries: number;
}

/** Takes up to `limit` notes whose next try has come, and sets each one's next try further off
 *  (5, 10, 20 … minutes, at most 6 hours), so a second run at once, or a run after a crash, takes none
 *  of them again until then. */
export async function takeDueEmailChangedNotes(sql: Sql, limit: number): Promise<DueEmailChangedNote[]> {
  const rows = await sql<{ id: string; old_email: string; new_email: string; note_tries: number }[]>`
    WITH due AS (
      SELECT id FROM email_changes
      WHERE note_next_try_at <= now()
      ORDER BY note_next_try_at
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    )
    UPDATE email_changes AS c
    SET note_tries = c.note_tries + 1,
        note_next_try_at = now() + make_interval(mins => LEAST(5 * power(2, c.note_tries)::int, 360))
    FROM due WHERE c.id = due.id
    RETURNING c.id, c.old_email::text AS old_email, c.new_email::text AS new_email, c.note_tries`;
  return rows.map((row) => ({ id: row.id, oldEmail: row.old_email, newEmail: row.new_email, tries: row.note_tries }));
}

/** Sent, or given up on: no more tries. */
export async function emailChangedNoteDone(sql: Sql, id: string): Promise<void> {
  await sql`UPDATE email_changes SET note_next_try_at = NULL WHERE id = ${id}`;
}

/** Changes whose Undo days are over: the old address is kept no longer. */
export async function dropEndedEmailChanges(sql: Sql): Promise<number> {
  const rows = await sql<{ id: string }[]>`DELETE FROM email_changes WHERE expires_at <= now() RETURNING id`;
  return rows.length;
}
