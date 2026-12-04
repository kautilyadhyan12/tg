// Gym workouts from a watch through Google Health Connect (ROADMAP Stage 5 item 40d): the rules both sides read. Which
// sessions come in is tested against EVERY kind Health Connect has, read from Google's own library rather than from this
// code's list (connect-client 1.1.0, `javap -constants androidx.health.connect.client.records.ExerciseSessionRecord`,
// 2026-12-04), and kinds it has never named; then names, calories, what the phone sends, and the shape it is sent in.
import { describe, expect, it } from "vitest";
import {
  APP_GYM_KINDS,
  APP_WORKOUT_HEART_MOST,
  APP_WORKOUT_LEAST_MS,
  APP_WORKOUT_MOST_MS,
  APP_WORKOUT_PAUSES_MOST,
  HC_SEGMENT_PAUSE,
  appGymKindName,
  appWorkoutKcalTaken,
  appWorkoutName,
  appWorkoutParts,
  isAppGymWorkout,
  saveAppWorkoutRequestSchema,
  type PhoneAppRun,
} from "../src/index.js";

const MIN = 60_000;
const OWN = "com.kwazo.app";

/** Every EXERCISE_TYPE_* in connect-client 1.1.0, by Google's own name. */
const HEALTH_CONNECT_KINDS: Readonly<Record<number, string>> = {
  0: "OTHER_WORKOUT", 2: "BADMINTON", 4: "BASEBALL", 5: "BASKETBALL", 8: "BIKING", 9: "BIKING_STATIONARY", 10: "BOOT_CAMP", 11: "BOXING",
  13: "CALISTHENICS", 14: "CRICKET", 16: "DANCING", 25: "ELLIPTICAL", 26: "EXERCISE_CLASS", 27: "FENCING", 28: "FOOTBALL_AMERICAN",
  29: "FOOTBALL_AUSTRALIAN", 31: "FRISBEE_DISC", 32: "GOLF", 33: "GUIDED_BREATHING", 34: "GYMNASTICS", 35: "HANDBALL",
  36: "HIGH_INTENSITY_INTERVAL_TRAINING", 37: "HIKING", 38: "ICE_HOCKEY", 39: "ICE_SKATING", 44: "MARTIAL_ARTS", 46: "PADDLING",
  47: "PARAGLIDING", 48: "PILATES", 50: "RACQUETBALL", 51: "ROCK_CLIMBING", 52: "ROLLER_HOCKEY", 53: "ROWING", 54: "ROWING_MACHINE",
  55: "RUGBY", 56: "RUNNING", 57: "RUNNING_TREADMILL", 58: "SAILING", 59: "SCUBA_DIVING", 60: "SKATING", 61: "SKIING", 62: "SNOWBOARDING",
  63: "SNOWSHOEING", 64: "SOCCER", 65: "SOFTBALL", 66: "SQUASH", 68: "STAIR_CLIMBING", 69: "STAIR_CLIMBING_MACHINE", 70: "STRENGTH_TRAINING",
  71: "STRETCHING", 72: "SURFING", 73: "SWIMMING_OPEN_WATER", 74: "SWIMMING_POOL", 75: "TABLE_TENNIS", 76: "TENNIS", 78: "VOLLEYBALL",
  79: "WALKING", 80: "WATER_POLO", 81: "WEIGHTLIFTING", 82: "WHEELCHAIR", 83: "YOGA",
};

/** The gym workouts Kd chose on 2026-12-04 ("gym workouts only": strength training, weightlifting, HIIT, yoga and
 *  similar; walks, outdoor rides, swims and sports later), by Google's names, each with the name the screens give it. */
const GYM: Readonly<Record<string, string>> = {
  OTHER_WORKOUT: "Workout",
  BIKING_STATIONARY: "Indoor cycling",
  BOOT_CAMP: "Boot camp",
  CALISTHENICS: "Calisthenics",
  ELLIPTICAL: "Elliptical",
  EXERCISE_CLASS: "Exercise class",
  HIGH_INTENSITY_INTERVAL_TRAINING: "HIIT",
  PILATES: "Pilates",
  ROWING_MACHINE: "Rowing machine",
  STAIR_CLIMBING_MACHINE: "Stair climber",
  STRENGTH_TRAINING: "Strength training",
  STRETCHING: "Stretching",
  WEIGHTLIFTING: "Weightlifting",
  YOGA: "Yoga",
};

const session = (type: number, lengthMs = 45 * MIN, app = "com.garmin.android.apps.connectmobile") => ({ type, app, startMs: 1_764_000_000_000, endMs: 1_764_000_000_000 + lengthMs });

describe("which of Health Connect's sessions come in as gym workouts", () => {
  it.each(Object.entries(HEALTH_CONNECT_KINDS))("kind %s (%s): in only where it is a gym workout, named as the screens name it", (number, google) => {
    const kind = Number(number);
    expect(isAppGymWorkout(session(kind), OWN)).toBe(Object.hasOwn(GYM, google));
    expect(appGymKindName(kind)).toBe(GYM[google] ?? null);
  });

  it("every kind on the list is one Health Connect has, so none is a number Google never wrote", () => {
    expect(Object.keys(APP_GYM_KINDS).map(Number).filter((k) => !Object.hasOwn(HEALTH_CONNECT_KINDS, k))).toEqual([]);
  });

  // Numbers a newer Health Connect may add, and numbers nothing writes: never brought in until a job names them.
  it.each([1, 3, 84, 85, 100, 999, -1, 0.5, Number.NaN])("kind %s, which Health Connect 1.1.0 has not named, is not brought in", (kind) => {
    expect(isAppGymWorkout(session(kind), OWN)).toBe(false);
    expect(appGymKindName(kind)).toBeNull();
  });

  it("a session KWAZO wrote itself is never brought in", () => {
    expect(isAppGymWorkout(session(70, 45 * MIN, OWN), OWN)).toBe(false);
  });

  it.each([
    [APP_WORKOUT_LEAST_MS - 1, false],
    [APP_WORKOUT_LEAST_MS, true],
    [APP_WORKOUT_MOST_MS, true],
    [APP_WORKOUT_MOST_MS + 1, false],
    [0, false],
    [-MIN, false],
  ])("a session %i ms long comes in: %s", (length, comes) => {
    expect(isAppGymWorkout(session(70, length), OWN)).toBe(comes);
  });
});

describe("names and calories", () => {
  it.each([
    ["Leg day", 70, "Leg day"],
    ["  Leg   day \u0000 ", 70, "Leg day"],
    [null, 70, "Strength training"],
    ["", 83, "Yoga"],
    ["   ", 0, "Workout"],
    ["x".repeat(80), 70, `${"x".repeat(59)}…`],
  ])("title %j of kind %i is named %j", (title, kind, name) => {
    expect(appWorkoutName(title, kind)).toBe(name);
  });

  it.each([
    [null, 1800, false],
    [0, 1800, false],
    [0.5, 1800, false],
    [1, 1800, true],
    [900, 1800, true],
    [901, 1800, false],
    [310, 0, false],
    [Number.NaN, 1800, false],
  ])("%s kcal over %i s taken: %s", (kcal, movingS, taken) => {
    expect(appWorkoutKcalTaken(kcal, movingS)).toBe(taken);
  });
});

describe("what the phone sends", () => {
  const start = 1_764_000_000_000;
  const whole = (lengthMs: number, more: Partial<PhoneAppRun> = {}): PhoneAppRun => ({
    id: "hc-1",
    app: "com.garmin.android.apps.connectmobile",
    appName: "Garmin Connect",
    type: 70,
    title: null,
    startMs: start,
    endMs: start + lengthMs,
    route: "none",
    points: [],
    segments: [],
    heart: [],
    distance: [],
    kcal: [],
    ...more,
  });

  it("its pauses and heart rate inside it, its app's calories, and no distance", () => {
    const parts = appWorkoutParts(
      whole(50 * MIN, {
        segments: [[start + 20 * MIN, start + 30 * MIN, HC_SEGMENT_PAUSE], [start, start + 5 * MIN, 70]],
        heart: [[start - MIN, 90], [start + MIN, 120], [start + 40 * MIN, 150], [start + 51 * MIN, 99]],
        kcal: [[start, start + 50 * MIN, 310]],
        distance: [[start, start + 50 * MIN, 9000]],
      }),
    );
    expect(parts).toEqual({ startedAt: new Date(start).toISOString(), elapsedMs: 50 * MIN, pauses: [[20 * MIN, 30 * MIN]], heart: [[MIN, 120], [40 * MIN, 150]], kcal: 310 });
  });

  it("at most APP_WORKOUT_HEART_MOST heart rates, evenly, the first and the last kept; at most APP_WORKOUT_PAUSES_MOST pauses", () => {
    const heart: [number, number][] = Array.from({ length: 6 * 3600 }, (_, s) => [start + s * 1000, 100 + (s % 50)]);
    const segments: [number, number, number][] = Array.from({ length: 900 }, (_, i) => [start + i * 20_000, start + i * 20_000 + 5000, HC_SEGMENT_PAUSE]);
    const parts = appWorkoutParts(whole(6 * 3600 * 1000, { heart, segments }));
    expect(parts.heart.length).toBe(APP_WORKOUT_HEART_MOST);
    expect(parts.heart[0]).toEqual([0, 100]);
    expect(parts.heart.at(-1)).toEqual([(6 * 3600 - 1) * 1000, 100 + ((6 * 3600 - 1) % 50)]);
    expect(parts.pauses.length).toBe(APP_WORKOUT_PAUSES_MOST);
    expect(saveAppWorkoutRequestSchema.safeParse({ workoutId: "6f1c2a43-0b3a-8c1d-9e2f-112233445566", kind: 70, name: "Strength training", app: { id: "com.garmin.android.apps.connectmobile", name: "Garmin Connect" }, ...parts }).success).toBe(true);
  });

  it("the biggest body holds fewer list items than the server reads (`LIST_ITEMS_MOST`, 25,000): three for each heart rate and pause", () => {
    expect(3 * APP_WORKOUT_HEART_MOST + 3 * APP_WORKOUT_PAUSES_MOST + 10).toBeLessThan(25_000);
  });

  const body = (more: Record<string, unknown> = {}) => ({
    workoutId: "6f1c2a43-0b3a-8c1d-9e2f-112233445566",
    kind: 70,
    name: "Strength training",
    startedAt: new Date(start).toISOString(),
    elapsedMs: 45 * MIN,
    pauses: [],
    heart: [],
    kcal: null,
    app: { id: "com.garmin.android.apps.connectmobile", name: "Garmin Connect" },
    ...more,
  });

  it.each([
    ["a gym workout", {}, true],
    ["a run", { kind: 56 }, false],
    ["a walk", { kind: 79 }, false],
    ["a kind never named", { kind: 999 }, false],
    ["under a minute", { elapsedMs: APP_WORKOUT_LEAST_MS - 1 }, false],
    ["over six hours", { elapsedMs: APP_WORKOUT_MOST_MS + 1 }, false],
    ["a heart rate past six hours", { heart: [[APP_WORKOUT_MOST_MS + 1, 120]] }, false],
    ["a heart rate of 300", { heart: [[MIN, 300]] }, false],
    ["too many heart rates", { heart: Array.from({ length: APP_WORKOUT_HEART_MOST + 1 }, (_, i) => [i, 120]) }, false],
    ["too many pauses", { pauses: Array.from({ length: APP_WORKOUT_PAUSES_MOST + 1 }, (_, i) => [i, i + 1]) }, false],
    ["a package Android never writes", { app: { id: "../etc/passwd", name: "x" } }, false],
    ["an app with no name", { app: { id: "com.strava", name: "  " } }, false],
    ["a name with a NUL only", { name: "\u0000" }, false],
    ["an unknown field", { userId: "6f1c2a43-0b3a-8c1d-9e2f-112233445566" }, false],
  ])("%s is read: %s", (_what, more, read) => {
    expect(saveAppWorkoutRequestSchema.safeParse(body(more)).success).toBe(read);
  });
});
