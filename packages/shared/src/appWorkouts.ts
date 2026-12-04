// Gym workouts from a watch through Google Health Connect (ROADMAP Stage 5 item 40d): somebody trains at the gym with
// their watch recording it (Strength training, HIIT, Yoga, ...), the watch's own app puts the session into Health Connect,
// and the phone brings it in, as it brings in runs (40a). Kd, 2026-12-04: gym workouts only for now; walks, outdoor rides,
// swims and sports come later. A watch's gym workout shows on Today, in Progress's Calendar and on its own page, keeps the
// person's streak alive as a gym visit does, and earns no XP of its own, nor any badge but the streak's.
//
// These are the rules both sides read: which sessions are gym workouts, their names, what the phone sends (read through
// these schemas, never trusted), and what the server answers.
import { z } from "zod";
import { appRunParts, evenlyAtMost, type PhoneAppRun } from "./appRuns.js";
import { HEART_BPM_LEAST, HEART_BPM_MOST } from "./heartRate.js";
import { isWholePair, quickList } from "./quickList.js";

/** Health Connect's own numbers for the gym workouts brought in (`ExerciseSessionRecord.EXERCISE_TYPE_*`,
 *  androidx.health.connect:connect-client 1.1.0, read from the library itself), each with the name every screen gives it.
 *  Every other kind (running, walking, biking outside, swimming, sports) is not brought in here. 0 is the watch's own
 *  plain "Workout" (`EXERCISE_TYPE_OTHER_WORKOUT`), which watches use for a gym session they were not told the kind of. */
export const APP_GYM_KINDS: Readonly<Record<number, string>> = {
  0: "Workout",
  9: "Indoor cycling",
  10: "Boot camp",
  13: "Calisthenics",
  25: "Elliptical",
  26: "Exercise class",
  36: "HIIT",
  48: "Pilates",
  54: "Rowing machine",
  69: "Stair climber",
  70: "Strength training",
  71: "Stretching",
  81: "Weightlifting",
  83: "Yoga",
};

/** The name of a gym kind; null for a kind that is not one. */
export function appGymKindName(kind: number): string | null {
  return Object.hasOwn(APP_GYM_KINDS, kind) ? (APP_GYM_KINDS[kind] ?? null) : null;
}

/** A session shorter than this is a watch started by mistake, never a workout. */
export const APP_WORKOUT_LEAST_MS = 60_000;
/** A session longer than this is a watch left recording, never a gym workout: it is not brought in. */
export const APP_WORKOUT_MOST_MS = 6 * 3_600_000;
/** New gym workouts from other apps one person may save in a day: a first Set up brings in up to 30 days of them. */
export const APP_WORKOUTS_A_DAY_MOST = 100;
/** The most calories a minute of any gym workout is taken at, as a run's are (`APP_KCAL_A_MINUTE_MOST`): a watch that
 *  says more is not believed, and the workout shows no calories. */
export const APP_WORKOUT_KCAL_A_MINUTE_MOST = 30;
/** The most heart rates sent with one workout: an hour of one a second whole, a longer one evenly at fewer. With the most
 *  pauses, under the server's most list items in a body (`LIST_ITEMS_MOST`, 25,000: each heart rate holds three). */
export const APP_WORKOUT_HEART_MOST = 6000;
export const APP_WORKOUT_PAUSES_MOST = 500;
/** How many of the newest one read lists at most (Today's Recent Activity reads three). */
export const APP_WORKOUTS_LIST_MOST = 20;

/** A watch's calories, taken where they are more than none and no more than anybody burns in that time. */
export function appWorkoutKcalTaken(kcal: number | null, movingS: number): kcal is number {
  if (kcal === null || !(kcal >= 1) || !(movingS > 0)) return false;
  return kcal <= APP_WORKOUT_KCAL_A_MINUTE_MOST * (movingS / 60);
}

/** A session the phone brings in as a gym workout: one of APP_GYM_KINDS, from another app, from a minute to six hours. */
export function isAppGymWorkout(session: { type: number; app: string; startMs: number; endMs: number }, ownApp: string): boolean {
  if (appGymKindName(session.type) === null) return false;
  if (session.app === ownApp) return false;
  const length = session.endMs - session.startMs;
  return length >= APP_WORKOUT_LEAST_MS && length <= APP_WORKOUT_MOST_MS;
}

/** The workout's name: what its app or the person called it there ("Leg day"), else its kind's ("Strength training"). */
export function appWorkoutName(title: string | null, kind: number): string {
  const said = (title ?? "").replace(/\u0000/g, "").trim().replace(/\s+/g, " ");
  if (said !== "") return said.length > 60 ? `${said.slice(0, 59).trimEnd()}…` : said;
  return appGymKindName(kind) ?? "Workout";
}

/** What the phone sends for one gym workout, without its id, name, app and time zone: its times as ms into it, its pauses
 *  and heart rate inside it, and the active calories its app wrote for it. The same rules as a watch run's
 *  (`appRunParts`): a workout has no route and no distance. */
export interface AppWorkoutParts {
  startedAt: string;
  elapsedMs: number;
  pauses: [number, number][];
  heart: [number, number][];
  kcal: number | null;
}

export function appWorkoutParts(session: PhoneAppRun): AppWorkoutParts {
  const parts = appRunParts({ ...session, points: [], distance: [] });
  const elapsedMs = Math.min(parts.elapsedMs, APP_WORKOUT_MOST_MS);
  return {
    startedAt: parts.startedAt,
    elapsedMs,
    pauses: parts.pauses.filter(([from]) => from < elapsedMs).map(([from, to]): [number, number] => [from, Math.min(to, elapsedMs)]).slice(0, APP_WORKOUT_PAUSES_MOST),
    heart: evenlyAtMost(parts.heart.filter(([at]) => at <= elapsedMs), APP_WORKOUT_HEART_MOST),
    kcal: parts.kcal,
  };
}

// ── What the phone sends (POST /v1/training/app-workouts) ───────────────────────────────────────

const msIntoWorkout = z.number().int().min(0).max(APP_WORKOUT_MOST_MS);
const isMsPair = (value: unknown): value is [number, number] => isWholePair(value, [0, APP_WORKOUT_MOST_MS], [0, APP_WORKOUT_MOST_MS]);
const noNul = (text: string): string => text.replace(/\u0000/g, "");
const shortName = z.string().max(200).transform(noNul).pipe(z.string().trim().min(1).max(60));

/** One gym workout another app put into Health Connect. Its id is made on the phone from the person and Health Connect's
 *  own id, so sent again, from this phone or another, it is kept once; it is the Idempotency-Key. The server works its
 *  heart rate out from the readings and keeps only the average and the highest. */
export const saveAppWorkoutRequestSchema = z
  .object({
    workoutId: z.uuid().toLowerCase(),
    /** Health Connect's kind: one of APP_GYM_KINDS. */
    kind: z
      .number()
      .int()
      .refine((k) => appGymKindName(k) !== null, { message: "not a gym workout" }),
    name: shortName,
    startedAt: z.iso.datetime(),
    elapsedMs: msIntoWorkout.min(APP_WORKOUT_LEAST_MS),
    pauses: quickList(z.tuple([msIntoWorkout, msIntoWorkout]), isMsPair, APP_WORKOUT_PAUSES_MOST, "too many pauses"),
    /** [ms into it, beats a minute]. */
    heart: quickList(
      z.tuple([msIntoWorkout, z.number().int().min(HEART_BPM_LEAST).max(HEART_BPM_MOST)]),
      (value): value is [number, number] => isWholePair(value, [0, APP_WORKOUT_MOST_MS], [HEART_BPM_LEAST, HEART_BPM_MOST]),
      APP_WORKOUT_HEART_MOST,
      "too many heart rates",
    ),
    /** The active calories its app wrote for it, null where it wrote none. Any whole number is read: one nobody could
     *  have burned is not taken, never a workout refused for it alone. */
    kcal: z.number().int().min(0).max(1_000_000_000).nullable(),
    timeZone: z.string().min(1).max(64).optional(),
    /** The app that wrote it: its package name, and its name as the phone shows it. */
    app: z
      .object({
        id: z
          .string()
          .min(3)
          .max(255)
          .regex(/^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/),
        name: shortName,
      })
      .strict(),
  })
  .strict();
export type SaveAppWorkoutRequest = z.infer<typeof saveAppWorkoutRequestSchema>;

/** A gym workout from a watch as every screen shows it. `movingS`: its time less its pauses. `kcal` and the heart rate are
 *  null where the watch wrote none (or none anybody could have burned). */
export const appWorkoutSchema = z.object({
  id: z.uuid(),
  kind: z.number().int(),
  /** The kind's name ("Strength training"). */
  kindName: z.string(),
  name: z.string(),
  startedAt: z.iso.datetime(),
  endedAt: z.iso.datetime(),
  movingS: z.number().int().nonnegative(),
  kcal: z.number().int().nonnegative().nullable(),
  heartAvg: z.number().int().nullable(),
  heartMax: z.number().int().nullable(),
  /** The app it came from, as the phone showed its name ("Garmin Connect"). */
  fromApp: z.string(),
});
export type AppWorkout = z.infer<typeof appWorkoutSchema>;

/** What became of a gym workout sent: kept ("added"); already kept with this id ("had"); the same workout as one the
 *  person already has, recorded in KWAZO, a run, or another app's copy ("same"); deleted by the person, as this id or as
 *  the same workout from another app ("removed"). Every one is settled: the phone never sends it again. */
export const APP_WORKOUT_STATUSES = ["added", "had", "same", "removed"] as const;
export type AppWorkoutStatus = (typeof APP_WORKOUT_STATUSES)[number];

export const saveAppWorkoutResponseSchema = z.object({ status: z.enum(APP_WORKOUT_STATUSES), workout: appWorkoutSchema.nullable() }).strict();
export type SaveAppWorkoutResponse = z.infer<typeof saveAppWorkoutResponseSchema>;

export const appWorkoutsQuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(APP_WORKOUTS_LIST_MOST).default(3) }).strict();

/** The newest first. */
export const appWorkoutsListSchema = z.object({ items: z.array(appWorkoutSchema) });
export type AppWorkoutsList = z.infer<typeof appWorkoutsListSchema>;

// ── The phone's own file for a person's gym workouts from a watch (`apps/mobile/src/watch/workoutSync.ts`) ──────────

/** How many answered sessions the file keeps at most. */
export const WATCH_WORKOUTS_DONE_MOST = 5000;

/** The Health Connect ids the server has answered (each with when its session began), so none is sent twice; and the last
 *  look. */
export const watchWorkoutsFileSchema = z.object({
  version: z.literal(1),
  done: z.array(z.tuple([z.string().min(1).max(200), z.number()])).max(WATCH_WORKOUTS_DONE_MOST),
  last: z.object({ at: z.number(), added: z.number().int().min(0) }).nullable(),
});
export type WatchWorkoutsFile = z.infer<typeof watchWorkoutsFileSchema>;
