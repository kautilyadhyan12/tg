// Runs and gym workouts from Apple Health (ROADMAP Stage 5 item 41f-i): on an iPhone, a watch's own app (Apple's Workout
// app, Garmin Connect, Strava, Polar Flow, ...) saves the workout in Apple Health, and the phone brings it in as Android
// brings one in from Google Health Connect (40a, 40d); a smart scale's app saves its weighings there, brought in as
// Android's are (40c, 41f-ii). What the iPhone's own code hands over
// (`apps/mobile/modules/apple-health`, read through these schemas, never trusted) is turned here into the very session
// Android's hands over (`phoneAppSessionSchema`, `phoneAppRunSchema`), so one set of rules decides for both phones which
// sessions are runs and gym workouts, and what is sent.
//
// Apple's kinds are its own numbers (`HKWorkoutActivityType`), every one of them listed here from Apple's iPhone SDK and
// checked against it on GitHub's Mac (`modules/apple-health/check/ios/main.swift`). Each is a run, a gym workout of one of
// Health Connect's gym kinds (`APP_GYM_KINDS`, the list the Privacy Policy names), or passed over without being kept or
// sent: walks, rides outside, swims and sports wait for 40e, as on Android.
import { z } from "zod";
import { HC_RUNNING, HC_RUNNING_TREADMILL, HC_SEGMENT_PAUSE, type PhoneAppRun, type PhoneAppSession } from "./appRuns.js";
import { WEIGH_INS_READ_MOST, type PhoneWeighIns } from "./weighIns.js";

/** Every kind of workout Apple Health knows (`HKWorkoutActivityType`, by its Swift name), with Apple's own number. */
export const APPLE_KINDS = {
  americanFootball: 1,
  archery: 2,
  australianFootball: 3,
  badminton: 4,
  baseball: 5,
  basketball: 6,
  bowling: 7,
  boxing: 8,
  climbing: 9,
  cricket: 10,
  crossTraining: 11,
  curling: 12,
  cycling: 13,
  dance: 14,
  danceInspiredTraining: 15,
  elliptical: 16,
  equestrianSports: 17,
  fencing: 18,
  fishing: 19,
  functionalStrengthTraining: 20,
  golf: 21,
  gymnastics: 22,
  handball: 23,
  hiking: 24,
  hockey: 25,
  hunting: 26,
  lacrosse: 27,
  martialArts: 28,
  mindAndBody: 29,
  mixedMetabolicCardioTraining: 30,
  paddleSports: 31,
  play: 32,
  preparationAndRecovery: 33,
  racquetball: 34,
  rowing: 35,
  rugby: 36,
  running: 37,
  sailing: 38,
  skatingSports: 39,
  snowSports: 40,
  soccer: 41,
  softball: 42,
  squash: 43,
  stairClimbing: 44,
  surfingSports: 45,
  swimming: 46,
  tableTennis: 47,
  tennis: 48,
  trackAndField: 49,
  traditionalStrengthTraining: 50,
  volleyball: 51,
  walking: 52,
  waterFitness: 53,
  waterPolo: 54,
  waterSports: 55,
  wrestling: 56,
  yoga: 57,
  barre: 58,
  coreTraining: 59,
  crossCountrySkiing: 60,
  downhillSkiing: 61,
  flexibility: 62,
  highIntensityIntervalTraining: 63,
  jumpRope: 64,
  kickboxing: 65,
  pilates: 66,
  snowboarding: 67,
  stairs: 68,
  stepTraining: 69,
  wheelchairWalkPace: 70,
  wheelchairRunPace: 71,
  taiChi: 72,
  mixedCardio: 73,
  handCycling: 74,
  discSports: 75,
  fitnessGaming: 76,
  cardioDance: 77,
  socialDance: 78,
  pickleball: 79,
  cooldown: 80,
  swimBikeRun: 82,
  transition: 83,
  underwaterDiving: 84,
  other: 3000,
} as const;
export type AppleKindName = keyof typeof APPLE_KINDS;

/** How one of Apple's kinds is brought in: as Health Connect's kind `type`, named `title` where Health Connect's own name
 *  for that kind would not be Apple's ("Functional strength training", not "Strength training"). `indoorOnly`: only a
 *  workout its app marked as indoors (Apple's HKMetadataKeyIndoorWorkout): an exercise bike or a rowing machine, never a
 *  ride or a row outside, which wait for 40e. */
interface Taken {
  type: number;
  title: string | null;
  indoorOnly?: true;
}

/** The gym workouts, each as the Health Connect kind it is (`APP_GYM_KINDS`): strength training, HIIT, boot camp, yoga,
 *  Pilates, stretching, exercise classes, an elliptical, a rowing machine, a stair climber, an exercise bike, and a workout
 *  saved without a kind ("Other"). A running kind is a run (`appleKindOf`). Every kind not here is passed over. */
const GYM: Readonly<Partial<Record<AppleKindName, Taken>>> = {
  traditionalStrengthTraining: { type: 70, title: null },
  functionalStrengthTraining: { type: 70, title: "Functional strength training" },
  coreTraining: { type: 70, title: "Core training" },
  highIntensityIntervalTraining: { type: 36, title: null },
  crossTraining: { type: 10, title: "Cross training" },
  yoga: { type: 83, title: null },
  pilates: { type: 48, title: null },
  flexibility: { type: 71, title: null },
  barre: { type: 26, title: "Barre" },
  stepTraining: { type: 26, title: "Step training" },
  elliptical: { type: 25, title: null },
  stairClimbing: { type: 69, title: null },
  rowing: { type: 54, title: null, indoorOnly: true },
  cycling: { type: 9, title: null, indoorOnly: true },
  mixedCardio: { type: 0, title: "Mixed cardio" },
  mixedMetabolicCardioTraining: { type: 0, title: "Mixed cardio" },
  other: { type: 0, title: null },
};

/** Whether `name` is one of Apple's kinds' names. */
const isKindName = (name: string): name is AppleKindName => Object.hasOwn(APPLE_KINDS, name);
const NAME_OF: ReadonlyMap<number, AppleKindName> = new Map(
  Object.entries(APPLE_KINDS).flatMap(([name, n]): [number, AppleKindName][] => (isKindName(name) ? [[n, name]] : [])),
);

/** Apple's kind as Health Connect's (`type`, the number every rule of both phones reads) and its name where it is not
 *  Health Connect's; null for a kind that is neither a run nor a gym workout, or one Apple does not know. `indoor`: what
 *  its app said (HKMetadataKeyIndoorWorkout), null where it said nothing: a run said nothing of is a run outside. */
export function appleKindOf(kind: number, indoor: boolean | null): { type: number; title: string | null } | null {
  const name = NAME_OF.get(kind);
  if (name === undefined) return null;
  if (name === "running") return { type: indoor === true ? HC_RUNNING_TREADMILL : HC_RUNNING, title: null };
  const taken = GYM[name];
  if (taken === undefined || (taken.indoorOnly === true && indoor !== true)) return null;
  return { type: taken.type, title: taken.title };
}

/** Apple's own numbers for what happened inside a workout (`HKWorkoutEventType`). A pause is the person's own (`pause`,
 *  `resume`) or the watch's when it saw them stop (`motionPaused`, `motionResumed`); the rest are not pauses. */
export const APPLE_EVENTS = { pause: 1, resume: 2, lap: 3, marker: 4, motionPaused: 5, motionResumed: 6, segment: 7, pauseOrResumeRequest: 8 } as const;

/** The workout's pauses, [from, to] epoch ms, from its events ([kind, from, to]): paused while the person paused it or the
 *  watch did, either; a pause never resumed lasts to the end; each kept inside the workout. */
export function applePauses(events: readonly (readonly [number, number, number])[], startMs: number, endMs: number): [number, number][] {
  const order = [...events].filter(([, at]) => Number.isFinite(at)).sort((a, b) => a[1] - b[1]);
  const out: [number, number][] = [];
  let byPerson = false;
  let byWatch = false;
  let from: number | null = null;
  for (const [kind, at] of order) {
    if (kind === APPLE_EVENTS.pause) byPerson = true;
    else if (kind === APPLE_EVENTS.resume) byPerson = false;
    else if (kind === APPLE_EVENTS.motionPaused) byWatch = true;
    else if (kind === APPLE_EVENTS.motionResumed) byWatch = false;
    else continue;
    const paused = byPerson || byWatch;
    if (paused && from === null) from = at;
    if (!paused && from !== null) {
      out.push([from, at]);
      from = null;
    }
  }
  if (from !== null) out.push([from, endMs]);
  return out
    .map(([a, b]): [number, number] => [Math.max(a, startMs), Math.min(b, endMs)])
    .filter(([a, b]) => b > a);
}

/** Apple's own sources: an Apple Watch's or the iPhone's (Apple's Workout and Fitness apps), each named by Apple with the
 *  device's own id after it ("com.apple.health.<id>"). */
const APPLE_OWN = /^com\.apple\.health(\.[0-9A-Za-z-]+)?$/;
/** The name every one of Apple's own sources is sent with. */
export const APPLE_OWN_APP = "com.apple.health";
/** Apple's Health app itself, where a person types a weight in by hand (41f-ii): sent as Apple's own, named "Apple Health". */
const APPLE_HEALTH_APP = "com.apple.Health";

/** The app a workout came from, as it is sent and shown: its own bundle id and name, but for Apple's own, which is sent as
 *  "com.apple.health" and named by the device that recorded it, "Apple Watch" or "iPhone": the device's own id is never
 *  sent, nor the name the person gave it ("Kd's Apple Watch"). `device`: Apple's model id of the device that recorded it
 *  ("Watch7,3", "iPhone17,1"), null where Apple said none. */
export function appleAppOf(bundleId: string, sourceName: string, device: string | null): { app: string; appName: string } {
  if (bundleId === APPLE_HEALTH_APP) return { app: APPLE_OWN_APP, appName: "Apple Health" };
  if (APPLE_OWN.test(bundleId)) {
    const appName = device?.startsWith("Watch") === true ? "Apple Watch" : device?.startsWith("iPhone") === true ? "iPhone" : "Apple Health";
    return { app: APPLE_OWN_APP, appName };
  }
  const said = sourceName.replace(/\u0000/g, "").trim();
  return { app: bundleId, appName: said === "" ? "Apple Health" : said };
}

// ── What the iPhone's own code hands over (`apps/mobile/modules/apple-health`) ─────────────

/** The most of each the iPhone's code reads and these schemas take: as many workouts as Android's list may hold
 *  (`APP_SESSIONS_MOST`), and as many places, readings and stretches as a session Android's code hands over. */
export const APPLE_MOST = { workouts: 5000, places: 200_000, readings: 200_000, spans: 20_000, events: 20_000 } as const;

const epochMs = z.number();
const span = z.tuple([epochMs, epochMs, z.number()]);

/** One workout as Apple Health lists it: its own id, the app and device that saved it, Apple's kind, whether its app said
 *  it was indoors, its times, and whether a route from the same app lies inside it. */
export const phoneAppleWorkoutSchema = z.object({
  id: z.string().min(1).max(200),
  app: z.string().min(1).max(255),
  appName: z.string().max(200),
  device: z.string().max(100).nullable(),
  kind: z.number().int(),
  indoor: z.boolean().nullable(),
  startMs: epochMs,
  endMs: epochMs,
  route: z.boolean(),
});
export type PhoneAppleWorkout = z.infer<typeof phoneAppleWorkoutSchema>;
export const phoneAppleWorkoutsSchema = z.array(phoneAppleWorkoutSchema).max(APPLE_MOST.workouts);

/** One workout read whole: its route (the workout's own), its events, and the heart rate, distance and active calories
 *  ITS OWN app saved over its time, with the totals Apple keeps for it (null where none). */
export const phoneAppleWholeSchema = phoneAppleWorkoutSchema.extend({
  points: z.array(z.tuple([epochMs, z.number(), z.number(), z.number().nullable()])).max(APPLE_MOST.places),
  events: z.array(z.tuple([z.number().int(), epochMs, epochMs])).max(APPLE_MOST.events),
  heart: z.array(z.tuple([epochMs, z.number()])).max(APPLE_MOST.readings),
  distance: z.array(span).max(APPLE_MOST.spans),
  kcal: z.array(span).max(APPLE_MOST.spans),
  distanceM: z.number().nullable(),
  kcalTotal: z.number().nullable(),
});
export type PhoneAppleWhole = z.infer<typeof phoneAppleWholeSchema>;

/** The workout as Android's session, for the rules both phones share; null where it is neither a run nor a gym workout.
 *  `route` is "data" where its app saved a route inside it (read with the workout, never asked about run by run). */
export function appleSessionOf(w: PhoneAppleWorkout): PhoneAppSession | null {
  const kind = appleKindOf(w.kind, w.indoor);
  if (kind === null) return null;
  const { app, appName } = appleAppOf(w.app, w.appName, w.device);
  return { id: w.id, app, appName, type: kind.type, title: kind.title, startMs: w.startMs, endMs: w.endMs, route: w.route ? "data" : "none" };
}

/** The workout read whole as Android's: its pauses as Health Connect's pause segments, and Apple's totals for it each as
 *  one span over the whole workout, which `appTotalOf` takes before the pieces. Null where it is neither a run nor a gym
 *  workout. */
export function appleRunOf(w: PhoneAppleWhole): PhoneAppRun | null {
  const head = appleSessionOf(w);
  if (head === null) return null;
  const whole = (total: number | null): [number, number, number][] => (total === null ? [] : [[w.startMs, w.endMs, total]]);
  return {
    ...head,
    route: w.points.length > 0 ? "data" : "none",
    points: w.points,
    segments: applePauses(w.events, w.startMs, w.endMs).map(([from, to]): [number, number, number] => [from, to, HC_SEGMENT_PAUSE]),
    heart: w.heart,
    distance: [...whole(w.distanceM), ...w.distance],
    kcal: [...whole(w.kcalTotal), ...w.kcal],
  };
}

// ── Weight (41f-ii) ─────────────────────────────────────────────────────────────────────────────

/** Each weighing Apple Health holds in the time asked, oldest first, as `[its id, when (epoch ms), kilograms (Apple's own
 *  sum from the unit it was saved in), the app's bundle id, the app's name, the device's model id or null]`. */
export const phoneAppleWeighInsSchema = z
  .array(z.tuple([z.string().min(1).max(200), epochMs, z.number(), z.string().max(255), z.string().max(200), z.string().max(100).nullable()]))
  .max(WEIGH_INS_READ_MOST);
export type PhoneAppleWeighIns = z.infer<typeof phoneAppleWeighInsSchema>;

/** The weighings as Android's (`phoneWeighInsSchema`), each from the app named as a workout's is (`appleAppOf`): Apple's own
 *  sent as "com.apple.health", never the device's id or the name the person gave it. */
export function appleWeighInsOf(rows: PhoneAppleWeighIns): PhoneWeighIns {
  return rows.map(([id, atMs, kg, bundleId, sourceName, device]): PhoneWeighIns[number] => {
    const { app, appName } = appleAppOf(bundleId, sourceName, device);
    return [id, atMs, kg, app, appName];
  });
}
