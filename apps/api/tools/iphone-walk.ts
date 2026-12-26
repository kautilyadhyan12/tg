// THE IPHONE WALK'S SERVER SIDE (ROADMAP Stage 5 41b-i). GitHub's Mac signs a made-up walker in on a pretend iPhone and
// takes a picture of every screen (apps/mobile/walk/walk.mjs), pressing every answer as a person does (Kd, 2026-12-09).
// Between the walk's parts this makes through the server what a member never makes by hand: a business the walker trains
// at (its owner makes it in the console) and a workout of yesterday's, so the Gym tab and Share have something to show.
// When the walk could not finish Before you start or setup, the walk is red, and this finishes them only so that the rest
// of the app can still be pictured.
// It runs only on the empty database the walk made on that Mac (never one off the machine), as the walker alone: the
// newest session the phone holds, as tools/local-api.ts's walks do. It prints no token, code or email.
//   node --import tsx tools/iphone-walk.ts <answers|start|finish|gym|state> <the walker's email>
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import {
  CURRENT_DISCLAIMER_VERSION,
  PRIVACY_VERSION,
  TERMS_VERSION,
  businessAgreedNow,
  createOrgRequestSchema,
  createOrgResponseSchema,
  patchOnboardingRequestSchema,
  putHealthScreeningRequestSchema,
  startRequestSchema,
  workoutSaveSchema,
  type WorkoutSave,
} from "@app/shared";
import { loadConfig } from "../src/config.js";
import { signAccessToken } from "../src/modules/auth/tokens.js";
import { appMemberValues, linkAppMember, placeOnList } from "../src/modules/orgs/memberList/placeOnList.js";
import { lockGym, memberContact } from "../src/modules/orgs/memberList/repo.js";

const config = loadConfig(process.env);
const host = new URL(config.DATABASE_URL).hostname.toLowerCase();
if (host !== "localhost" && host !== "127.0.0.1" && host !== "[::1]") {
  throw new Error("tools/iphone-walk.ts runs only on a database on this computer (localhost).");
}
const API = `http://localhost:${String(config.PORT)}`;
/** The walk's own words for the version the app sends: never a store version. */
const APP_VERSION = "iphone-walk";
const ZONE = "UTC";

const [step, email] = process.argv.slice(2);
const STEPS = ["answers", "start", "finish", "gym", "state"] as const;
type Step = (typeof STEPS)[number];
const isStep = (text: string | undefined): text is Step => STEPS.some((s) => s === text);
if (!isStep(step) || email === undefined || email === "") {
  throw new Error(`Usage: tools/iphone-walk.ts <${STEPS.join("|")}> <the walker's email>`);
}

const sql = postgres(config.DATABASE_URL, { prepare: false, max: 1 });

/** The walker's id and an access token on the newest session their phone holds. */
async function walker(): Promise<{ id: string; token: string }> {
  const rows = await sql<{ id: string; family_id: string }[]>`
    SELECT u.id, r.family_id FROM users u JOIN refresh_tokens r ON r.user_id = u.id
    WHERE u.email = ${email ?? ""} AND r.revoked_at IS NULL AND r.expires_at > now()
    ORDER BY r.created_at DESC LIMIT 1`;
  const row = rows[0];
  if (row === undefined) throw new Error("The walker is not signed in on the pretend iPhone.");
  return { id: row.id, token: signAccessToken(row.id, config, row.family_id) };
}

/** One call to the walk's own server, as the walker. Throws with the status and the server's error word alone. */
async function call(token: string, method: string, path: string, body?: unknown, key: string = randomUUID()): Promise<unknown> {
  const answer = await fetch(API + path, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(body === undefined ? {} : { "content-type": "application/json", "idempotency-key": key }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await answer.text();
  if (!answer.ok) {
    const word = /"error":"([a-z_]{1,60})"/.exec(text)?.[1] ?? "no error word";
    throw new Error(`${method} ${path.split("?")[0] ?? path} answered ${String(answer.status)} (${word})`);
  }
  return text === "" ? null : (JSON.parse(text) as unknown);
}

/** Every setup answer, for a walk that could not give them by hand. */
async function answers(token: string): Promise<void> {
  const body = patchOnboardingRequestSchema.parse({
    displayName: "Sam Walker",
    weightGoal: "lose",
    fitnessGoals: [],
    gender: "prefer_not_to_say",
    heightCm: 175,
    weightKg: 80,
    targetWeightKg: 74,
    pace: "steady",
    dayActivity: "on_feet",
    fitnessLevel: "intermediate",
    pushUpsMax: null,
    plankHoldSeconds: null,
    trainingDays: 3,
    sessionMinutes: 45,
    availableEquipment: ["dumbbells"],
    trainingPlaces: ["home"],
    diet: "non_vegetarian",
    mealsPerDay: 3,
  });
  await call(token, "PATCH", `/v1/users/me/onboarding?timeZone=${ZONE}`, body);
  await call(token, "PUT", "/v1/users/me/health-screening", putHealthScreeningRequestSchema.parse({ hasCondition: false }));
  for (const [purpose, wordingVersion] of [
    ["health_step", CURRENT_DISCLAIMER_VERSION.health_step],
    ["plan_screen", CURRENT_DISCLAIMER_VERSION.plan_screen],
  ] as const) {
    await call(token, "POST", "/v1/users/me/consents", { purpose, wordingVersion, appVersion: APP_VERSION });
  }
}

/** Before you start, as its Agree and continue sends it: a walker of 34, every agreement of today. */
async function start(token: string): Promise<void> {
  const body = startRequestSchema.parse({
    dateOfBirth: "1992-03-14",
    timeZone: ZONE,
    locale: "en-US",
    agreed: { note: CURRENT_DISCLAIMER_VERSION.sign_up, terms: TERMS_VERSION, privacy: PRIVACY_VERSION },
    appVersion: APP_VERSION,
  });
  await call(token, "POST", "/v1/users/me/start", body);
}

/** The walker on the business's member list, as its staff put an app member there: without a record there, My membership has no
 *  lines to open (44b). By the server's own code and not its route, which asks for a paid plan: on one, the walker would have
 *  the paid features on every other page pictured. */
async function onItsList(gymId: string, userId: string): Promise<void> {
  await sql.begin(async (tx) => {
    await lockGym(tx, gymId);
    const contact = await memberContact(tx, gymId, userId);
    if (contact === null) throw new Error("The walker is not a member of the business just made.");
    const placed = await placeOnList(tx, { gymId, userId, at: new Date(), values: appMemberValues(contact), source: "member", revive: (stored) => stored.values });
    if (!(await linkAppMember(tx, gymId, userId, placed.entryId))) throw new Error("The walker's record was not linked to them.");
  });
}

/** What the camera would have kept of a set of ten squats, the last three less deep: numbers made up for the walk, so that the workout
 *  has a form score and the form report (65i-c) something to show. */
const CAMERA_TEN = {
  done: 10,
  left: null,
  engineVersion: "2.3.0",
  summary: {
    definitionVersion: 1,
    repScores: [100, 100, 100, 100, 100, 100, 100, 88, 78, 65],
    faultCounts: { lean_forward: 1 },
    watchedMs: 29_000,
    tempoMsAvg: 2_200,
    romStats: null,
    view: "side" as const,
    quality: {
      range: [100, 100, 100, 100, 100, 100, 100, 88, 78, 65],
      tempo: Array.from({ length: 10 }, () => 100),
      stability: Array.from({ length: 10 }, () => 100),
      technique: Array.from({ length: 10 }, () => 100),
      depth: [100, 98, 100, 99, 97, 96, 95, 85, 81, 76],
      back: [100, 100, 99, 100, 100, 98, 100, 99, 100, null],
      at: Array.from({ length: 10 }, (_, i) => 1_000 + i * 2_800),
      outMs: Array.from({ length: 10 }, () => 1_100),
      backMs: Array.from({ length: 10 }, () => 1_100),
      steadyRule: null,
      short: {},
    },
  },
};

/** A business the walker trains at, with the walker on its member list, and a workout of yesterday's. */
async function gym({ id, token }: { id: string; token: string }): Promise<void> {
  const org = createOrgRequestSchema.parse({
    agreed: businessAgreedNow(),
    trainsHere: true,
    name: "Harbour Strength",
    city: "Austin",
    country: "US",
    timezone: "America/Chicago",
  });
  const made = createOrgResponseSchema.parse(await call(token, "POST", "/v1/orgs", org));
  await onItsList(made.org.id, id);
  const started = Date.now() - 26 * 3_600_000;
  const sets: WorkoutSave["sets"] = [];
  let at = 0;
  for (const [exercise, measuredIn, done, kg] of [
    ["squat", "reps", 10, 60],
    ["squat", "reps", 10, 60],
    ["squat", "reps", 8, 65],
    ["plank", "time", 60, null],
  ] as const) {
    const durationMs = measuredIn === "time" ? done * 1000 : 30_000;
    sets.push({
      exercise,
      position: sets.length,
      measuredIn,
      target: done,
      done,
      weightGrams: kg === null ? null : kg * 1000,
      restSeconds: 60,
      durationMs,
      // The first two by the camera, so the workout has a form score and the report of it (65i-c).
      ...(sets.length < 2 ? { counted: "camera" as const, camera: CAMERA_TEN } : { counted: "hand" as const }),
    });
    at += durationMs + 60_000;
  }
  const workout = workoutSaveSchema.parse({
    workoutId: randomUUID(),
    name: "Leg day",
    startedAt: new Date(started).toISOString(),
    endedAt: new Date(started + at + 120_000).toISOString(),
    timeZone: ZONE,
    startedFrom: "none",
    effort: null,
    heart: [],
    platform: "ios",
    appVersion: APP_VERSION,
    sets,
    trainedMs: at,
  });
  // A workout's key is its own id, as the phone sends it.
  await call(token, "POST", "/v1/workouts", workout, workout.workoutId);
}

try {
  const who = await walker();
  if (step === "answers") await answers(who.token);
  else if (step === "start") await start(who.token);
  else if (step === "finish") await call(who.token, "PATCH", `/v1/users/me/onboarding?timeZone=${ZONE}`, { onboardingCompleted: true });
  else if (step === "gym") await gym(who);
  else {
    // Where the walker stands, for the walk to decide its next part: one line of JSON.
    const rows = await sql<{ started: boolean; set_up: boolean }[]>`
      SELECT u.date_of_birth IS NOT NULL AS started, COALESCE(o.onboarding_completed, false) AS set_up
      FROM users u LEFT JOIN user_fitness_profiles o ON o.user_id = u.id WHERE u.id = ${who.id}`;
    const row = rows[0];
    console.log(JSON.stringify({ started: row?.started ?? false, setUp: row?.set_up ?? false }));
  }
  if (step !== "state") console.log(`iphone-walk ${step}: done`);
} finally {
  await sql.end();
}
