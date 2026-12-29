// Runs from a watch through Health Connect (ROADMAP Stage 5 item 40a): somebody runs with only their watch, the
// watch's own app (Garmin Connect, Samsung Health, Fitbit, ...) puts the run into Android's Health Connect, and the
// phone brings it into Your runs. These are the rules both sides read: what the phone's Android code hands over (read
// through these schemas, never trusted), which of those are runs to bring in, which distance and calories are the
// run's, and when two runs are the same run told twice (`mostlyOverlaps`, the job's worst thing: a run counted twice).
// Walks and other workouts come with item 40d (Kd, 2026-12-03).
import { z } from "zod";
import { RUN_MAX_ELAPSED_MS, RUN_MAX_PAUSES, RUN_MAX_POINTS, recordSpeed } from "./runMaths.js";
import { HEART_BPM_LEAST, HEART_BPM_MOST } from "./heartRate.js";
import { TREADMILL_MOST_M } from "./indoorRun.js";

/** Health Connect's own numbers for a run outside and a run on a treadmill (`ExerciseSessionRecord.EXERCISE_TYPE_RUNNING`
 *  and `EXERCISE_TYPE_RUNNING_TREADMILL`, androidx.health.connect:connect-client 1.1.0). Every other kind is not a run. */
export const HC_RUNNING = 56;
export const HC_RUNNING_TREADMILL = 57;
/** Health Connect's own number for a pause inside a session (`ExerciseSegment.EXERCISE_SEGMENT_TYPE_PAUSE`). */
export const HC_SEGMENT_PAUSE = 39;

/** The app that wrote a run or a workout, by its own id, as the server keeps it: an Android package name
 *  ("com.garmin.android.apps.connectmobile"), or an iPhone app's bundle id (41f-i), which may hold a hyphen
 *  ("com.nike.nikeplus-gps", "com.sports-tracker.suunto.iphone"), begin a part with a digit, or have no dot at all
 *  ("RunKeeperPro"), as Apple's App Store listed them on 2026-12-13. Letters, digits, "_" and "-", in parts joined by dots. */
export const appIdSchema = z
  .string()
  .min(3)
  .max(255)
  .regex(/^[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*$/);

/** How far back the phone looks: Health Connect lets an app read 30 days before it was first allowed, and no further. */
export const APP_RUNS_BACK_DAYS = 30;
/** A session shorter than this is a watch started by mistake, never a run. */
export const APP_RUN_LEAST_MS = 60_000;
/** New runs from another app one person may save in a day: a first connect brings in up to 30 days of them, two a day
 *  for the keenest runner. A run sent again is answered before it and is not counted. */
export const APP_RUNS_A_DAY_MOST = 100;
/** New runs from another app one person may SEND in a day, kept or not: three apps' copies of every run a day may keep. A
 *  copy or a run refused is worked out whole before it is known, so neither may be sent without end (40f's re-check, N1). */
export const APP_RUN_SENDS_A_DAY_MOST = 3 * APP_RUNS_A_DAY_MOST;
/** The most calories a minute of running is taken at: a 100 kg runner at 20 km/h burns about 23 (the Compendium's
 *  running rows, `metAtSpeed`). A watch that says more is not believed, and the run's calories are worked out from its
 *  pace as KWAZO's own runs are. */
export const APP_KCAL_A_MINUTE_MOST = 30;

/** Two runs are the same run told twice when they share at least half of the LONGER one's time, so each covers most
 *  of the other: a watch's run that Garmin Connect and Strava both put into Health Connect, or a run recorded in KWAZO
 *  and on a watch at once. A short run inside a long one (a warm-up recorded in KWAZO while the watch ran the hour) is
 *  two runs, and both are kept: the one never takes the other's place (round one, H1). Runs that only touch, or
 *  overlap by a few minutes, are two runs. */
export function mostlyOverlaps(aStartMs: number, aEndMs: number, bStartMs: number, bEndMs: number): boolean {
  const shared = Math.min(aEndMs, bEndMs) - Math.max(aStartMs, bStartMs);
  if (!(shared > 0)) return false;
  const longer = Math.max(aEndMs - aStartMs, bEndMs - bStartMs);
  return shared * 2 >= longer;
}

/** A watch's distance, taken only where somebody could have run it in that moving time, as a treadmill's is. */
export function appDistanceTaken(distanceM: number | null, movingS: number): distanceM is number {
  if (distanceM === null || !(distanceM >= 1) || distanceM > TREADMILL_MOST_M || !(movingS > 0)) return false;
  return distanceM / movingS <= recordSpeed(movingS);
}

/** A watch's calories, taken where they are more than none and no more than anybody burns running. */
export function appKcalTaken(kcal: number | null, movingS: number): kcal is number {
  if (kcal === null || !(kcal >= 1) || !(movingS > 0)) return false;
  return kcal <= APP_KCAL_A_MINUTE_MOST * (movingS / 60);
}

// ── What the phone's Android code hands over (`apps/mobile/modules/health-connect`) ─────────────

const epochMs = z.number();
/** Words another app wrote, cut to `most` letters: too many are never a reason to refuse the run they came with. */
export const cutTo = (most: number) => z.string().transform((words) => words.slice(0, most));
/** A session as Health Connect lists it: who wrote it, its kind, its times, and whether its route can be read. */
export const phoneAppSessionSchema = z.object({
  /** Health Connect's own id for the session. */
  id: z.string().min(1).max(200),
  /** The app that wrote it, by its Android package name. */
  app: z.string().min(1).max(255),
  /** That app's name as the phone shows it; null where Android would not say. */
  appName: cutTo(200).nullable(),
  type: z.number().int(),
  title: cutTo(2000).nullable(),
  startMs: epochMs,
  endMs: epochMs,
  /** "data": its route came with it; "consent": it has one that Android asks about run by run; "none": no route. */
  route: z.enum(["data", "consent", "none"]),
});
export type PhoneAppSession = z.infer<typeof phoneAppSessionSchema>;
/** The most sessions read in one look: 30 days of them, more than anybody records. */
export const APP_SESSIONS_MOST = 5000;

/** The sessions a phone handed over, each read on its own, so one that cannot be read never holds up the others (40f, L5):
 *  `unread` where one of them could not be and may have been a run or a gym workout. Null: not a list at all. */
export function readAppSessions(raw: unknown): { sessions: PhoneAppSession[]; unread: boolean } | null {
  if (!Array.isArray(raw)) return null;
  const sessions: PhoneAppSession[] = [];
  let unread = false;
  for (const one of raw.slice(0, APP_SESSIONS_MOST)) {
    const read = phoneAppSessionSchema.safeParse(one);
    if (read.success) sessions.push(read.data);
    else unread = true;
  }
  return { sessions, unread };
}

/** A stretch of a total another app wrote: [from, to, amount], epoch ms, metres or kcal. */
const spanSchema = z.tuple([epochMs, epochMs, z.number()]);
export type AppSpan = z.infer<typeof spanSchema>;

/** One session read whole: its route, its segments, the heart rate, distance and active calories its own app wrote over
 *  its time. Each list is that app's alone (`dataOriginFilter`). */
export const phoneAppRunSchema = phoneAppSessionSchema.extend({
  /** [epoch ms, latitude, longitude, how sure in metres or null]. */
  points: z.array(z.tuple([epochMs, z.number(), z.number(), z.number().nullable()])).max(200_000),
  /** Its segments: [from, to, Health Connect's kind], epoch ms; a pause is HC_SEGMENT_PAUSE. */
  segments: z.array(z.tuple([epochMs, epochMs, z.number().int()])).max(20_000),
  /** [epoch ms, beats a minute]. */
  heart: z.array(z.tuple([epochMs, z.number()])).max(200_000),
  distance: z.array(spanSchema).max(20_000),
  kcal: z.array(spanSchema).max(20_000),
});
export type PhoneAppRun = z.infer<typeof phoneAppRunSchema>;

/** A run's route as Android's own box hands it over when the person allows it for that one run (40a-ii, Show map):
 *  [epoch ms, latitude, longitude, how sure in metres or null]; null where they did not allow it, or it had none. */
export const phoneRouteSchema = z.array(z.tuple([epochMs, z.number(), z.number(), z.number().nullable()])).max(200_000).nullable();

// ── Which sessions are runs, and what a run's numbers are ───────────────────────────────────────

/** A session the phone brings in: a run or a treadmill run, from another app, from one minute to a day long. */
export function isAppRun(session: Pick<PhoneAppSession, "type" | "app" | "startMs" | "endMs">, ownApp: string): boolean {
  if (session.type !== HC_RUNNING && session.type !== HC_RUNNING_TREADMILL) return false;
  if (session.app === ownApp) return false;
  const length = session.endMs - session.startMs;
  return length >= APP_RUN_LEAST_MS && length <= RUN_MAX_ELAPSED_MS;
}

/** The order the runs are sent in: a run with its route before one without, then the oldest first. Two apps' copies of
 *  one run are the same run (`mostlyOverlaps`), and the first saved stays: the one with the map. */
export function appRunsInOrder<T extends Pick<PhoneAppSession, "route" | "startMs" | "id">>(sessions: readonly T[]): T[] {
  return [...sessions].sort((a, b) => Number(a.route !== "data") - Number(b.route !== "data") || a.startMs - b.startMs || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** A slack at each end for a total written a little apart from its session (a watch rounds to the second or minute). */
const EDGE_MS = 60_000;
/** A total covering this much of the session is the run's own total, written once for the whole run; pieces are added
 *  up only where they cover this much of its moving time. */
const WHOLE_SHARE = 0.9;

/** The run's total from the spans its app wrote (a distance or active calories): one span that covers the run whole is
 *  its total (the largest, where an app wrote it twice); otherwise the pieces that lie inside it are added up, where they
 *  cover nearly all of its moving time (`movingMs`, the run less its pauses): pieces over half of it would be half its
 *  distance, saved as the whole (round one, H2). Spans that reach outside the run are another day's (an all-day count)
 *  and never added. Null where there is none to trust. */
export function appTotalOf(spans: readonly AppSpan[], startMs: number, endMs: number, movingMs = endMs - startMs): number | null {
  const length = endMs - startMs;
  if (!(length > 0)) return null;
  const inside = spans.filter(([from, to, amount]) => from >= startMs - EDGE_MS && to <= endMs + EDGE_MS && to > from && amount >= 0 && Number.isFinite(amount));
  const whole = inside.filter(([from, to]) => to - from >= WHOLE_SHARE * length);
  if (whole.length > 0) return Math.max(...whole.map(([, , amount]) => amount));
  if (inside.length === 0) return null;
  // Pieces: each moment counted once, so two pieces over the same minutes are not both added.
  const sorted = [...inside].sort((a, b) => a[0] - b[0]);
  let covered = 0;
  let total = 0;
  let reached = -Infinity;
  for (const [from, to, amount] of sorted) {
    if (from < reached) continue;
    covered += to - from;
    total += amount;
    reached = to;
  }
  return covered >= WHOLE_SHARE * Math.min(length, Math.max(0, movingMs)) ? total : null;
}

/** Keeps at most `most` of a list, evenly, the first and the last always kept. */
export function evenlyAtMost<T>(list: readonly T[], most: number): T[] {
  if (list.length <= most) return [...list];
  if (most <= 0) return [];
  if (most === 1) return list.slice(0, 1);
  const out: T[] = [];
  const step = (list.length - 1) / (most - 1);
  for (let i = 0; i < most; i++) {
    const one = list[Math.round(i * step)];
    if (one !== undefined) out.push(one);
  }
  return out;
}

/** A run nobody has named, by the hour it began. */
const HOUR_NAMES = { morning: "Morning Run", afternoon: "Afternoon Run", evening: "Evening Run", night: "Night Run" } as const;
export function runNameAtHour(hour: number): string {
  if (hour >= 5 && hour < 12) return HOUR_NAMES.morning;
  if (hour >= 12 && hour < 17) return HOUR_NAMES.afternoon;
  if (hour >= 17 && hour < 21) return HOUR_NAMES.evening;
  return HOUR_NAMES.night;
}
const hourNames = new Set<string>(Object.values(HOUR_NAMES));
/** Whether a run still has the name its hour gave it: nobody named it. */
export const namedByHour = (name: string): boolean => hourNames.has(name);
/** Whether a run is an evening or a night one (63h): by its name while it still has the one its hour gave it, which was read
 *  where it was run, and by `hour`, the phone's own now, for one somebody named. */
export function ranAfterDark(name: string, hour: number): boolean {
  const byHour = namedByHour(name) ? name : runNameAtHour(hour);
  return byHour === HOUR_NAMES.evening || byHour === HOUR_NAMES.night;
}

/** The run's name: what its app called it, else "Treadmill Run" or `nameByHour`'s. */
export function appRunName(title: string | null, treadmill: boolean, nameByHour: string): string {
  const said = (title ?? "").replace(/\u0000/g, "").trim().replace(/\s+/g, " ");
  if (said !== "") return said.length > 60 ? `${said.slice(0, 59).trimEnd()}…` : said;
  return treadmill ? "Treadmill Run" : nameByHour;
}

/** What the phone sends for one run (`saveAppRunRequestSchema`, without its id, name and time zone): its times as ms
 *  into the run, each list in order with one entry a moment, inside the run, within the save's limits. */
export interface AppRunParts {
  startedAt: string;
  elapsedMs: number;
  treadmill: boolean;
  points: [number, number, number, number | null][];
  pauses: [number, number][];
  heart: [number, number][];
  distanceM: number | null;
  kcal: number | null;
}

/** Ms into the run, whole, inside it. */
const into = (atMs: number, startMs: number, elapsedMs: number): number => Math.min(elapsedMs, Math.max(0, Math.round(atMs - startMs)));

/** Keeps the first of each moment, in order of time. */
function oncePerMoment<T extends readonly [number, ...unknown[]]>(list: readonly T[]): T[] {
  const sorted = [...list].sort((a, b) => a[0] - b[0]);
  return sorted.filter((one, i) => i === 0 || one[0] !== sorted[i - 1]?.[0]);
}

/** The time a run's pauses cover, each moment once where two overlap. */
function pausedMsOf(pauses: readonly (readonly [number, number])[]): number {
  let paused = 0;
  let reached = -Infinity;
  for (const [from, to] of pauses) {
    const start = Math.max(from, reached);
    if (to > start) paused += to - start;
    reached = Math.max(reached, to);
  }
  return paused;
}

export function appRunParts(run: PhoneAppRun): AppRunParts {
  const elapsedMs = Math.min(RUN_MAX_ELAPSED_MS, Math.max(0, Math.round(run.endMs - run.startMs)));
  const treadmill = run.type === HC_RUNNING_TREADMILL;
  const within = (at: number): boolean => at >= run.startMs && at <= run.endMs;
  const points = treadmill
    ? []
    : evenlyAtMost(
        oncePerMoment(run.points.filter(([at, lat, lng]) => within(at) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180)).map(
          ([at, lat, lng, acc]): [number, number, number, number | null] => [into(at, run.startMs, elapsedMs), lat, lng, acc === null || !(acc >= 0) || acc > 100_000 ? null : acc],
        ),
        RUN_MAX_POINTS,
      );
  const pauses = run.segments
    .filter(([, , kind]) => kind === HC_SEGMENT_PAUSE)
    .map(([from, to]): [number, number] => [into(from, run.startMs, elapsedMs), into(to, run.startMs, elapsedMs)])
    .filter(([from, to]) => to > from)
    .sort((a, b) => a[0] - b[0])
    .slice(0, RUN_MAX_PAUSES);
  const heart = evenlyAtMost(
    oncePerMoment(run.heart.filter(([at, bpm]) => within(at) && Number.isInteger(Math.round(bpm)) && Math.round(bpm) >= HEART_BPM_LEAST && Math.round(bpm) <= HEART_BPM_MOST)).map(
      ([at, bpm]): [number, number] => [into(at, run.startMs, elapsedMs), Math.round(bpm)],
    ),
    RUN_MAX_POINTS,
  );
  const movingMs = elapsedMs - pausedMsOf(pauses);
  const distance = appTotalOf(run.distance, run.startMs, run.endMs, movingMs);
  const kcal = appTotalOf(run.kcal, run.startMs, run.endMs, movingMs);
  return {
    startedAt: new Date(run.startMs).toISOString(),
    elapsedMs,
    treadmill,
    // Two places at least make a line: one alone is no route.
    points: points.length >= 2 ? points : [],
    pauses,
    heart,
    distanceM: distance === null ? null : Math.round(distance),
    kcal: kcal === null ? null : Math.round(kcal),
  };
}

// ── The phone's own file for a person's runs from a watch (`apps/mobile/src/watch/watchRuns.ts`) ─────────────

/** How many answered runs, and runs not brought in, the file keeps at most. */
export const WATCH_DONE_MOST = 5000;
export const WATCH_NOT_BROUGHT_MOST = 50;
/** Maps the person allowed on a run's page and the server has not yet (40a-ii): kept until it has them, a few at most,
 *  each a run's whole body (up to its most points). */
export const WATCH_MAPS_MOST = 3;

/** The Health Connect ids the server has answered (each with when its run began), the runs not brought in and why, and
 *  the last look. `connected`: 40a's own Set up, read once as the person's Health Connect set up where their file of that
 *  (`healthConnectFileSchema`) is not there yet; never written since one Set up covers runs and steps (40b). */
export const watchRunsFileSchema = z.object({
  version: z.literal(1),
  connected: z.boolean().optional(),
  done: z.array(z.tuple([z.string().min(1).max(200), z.number()])).max(WATCH_DONE_MOST),
  notBrought: z
    .array(
      z.object({
        id: z.string().min(1).max(200),
        name: z.string().max(60),
        startMs: z.number(),
        app: z.string().max(60),
        message: z.string().max(200),
        /** Waiting for its distance (40f, H3): read again at each look, and brought in once it has one. False: the server
         *  has answered for good. Left out by a copy of the app from before, which never read one again. */
        waits: z.boolean().optional(),
      }),
    )
    .max(WATCH_NOT_BROUGHT_MOST),
  last: z.object({ at: z.number(), added: z.number().int().min(0) }).nullable(),
  /** Maps waiting for the server (40a-ii): the run's id, and the run read again with its route, as it is sent
   *  (`appRunRouteRequestSchema`, read again before it goes). A file from before has none. */
  maps: z
    .array(z.object({ runId: z.string().min(1).max(64), body: z.unknown() }))
    .max(WATCH_MAPS_MOST)
    .default([]),
  /** The Health Connect id of the run whose route was last asked for in Android's box and has not come back (40a-ii):
   *  written as the box opens, so it stands if Android closes KWAZO meanwhile; let go when a route comes. */
  noRoute: z.string().min(1).max(200).nullable().default(null),
  /** The run whose page sent the person to Health Connect's own page to allow routes (40a-ii, Kd's click-through):
   *  written before the page opens, so it stands if Android closes KWAZO meanwhile; back on that run's page with routes
   *  allowed, its map is added with no second press, and the note is let go. */
  allowing: z.string().min(1).max(64).nullable().default(null),
});
export type WatchRunsFile = z.infer<typeof watchRunsFileSchema>;

/** Health Connect, by the name every screen and the Privacy Policy give it: Kd chose "Google Health Connect" for people
 *  who have not heard of it (2026-12-03). The policy Google names stays "the Health Connect Permissions policy". */
export const HEALTH_CONNECT = "Google Health Connect";

/** Whether a person set up Google Health Connect on this phone: one Set up for everything KWAZO reads from it, runs,
 *  steps and weight (40b, 40c; Kd, 2026-12-04). A file of the person's own (`health-connect-<id>.json`): Android lets the APP read Health
 *  Connect, so somebody else who signs in on the same phone reads nothing of it until they set it up themselves. */
export const healthConnectFileSchema = z.object({
  version: z.literal(1),
  connected: z.boolean(),
  /** False where the person set up runs before one Set up covered steps (40a) and has not been asked about Steps since:
   *  their Steps box asks them, never says they turned it off. Left out: asked at Set up. */
  stepsAsked: z.boolean().optional(),
  /** True where the person was asked about Weight (40c): at a Set up since, or Allow on Body. Left out: set up before
   *  weight was read, never asked, so Body asks them and never says they turned it off. */
  weightAsked: z.boolean().optional(),
  /** True where the person's own last answer about Weight allowed it (40c, round one H1): at their own Set up or Allow.
   *  Android gives Weight to the APP, so somebody else's yes on this phone never counts as theirs. Left out: no. */
  weightAllowed: z.boolean().optional(),
});
export type HealthConnectFile = z.infer<typeof healthConnectFileSchema>;

/** The names of well-known fitness apps, for where Android does not tell the phone an app's name. Any other is said as
 *  HEALTH_CONNECT, which is where every one of them came from. */
const KNOWN_APPS: Readonly<Record<string, string>> = {
  "com.garmin.android.apps.connectmobile": "Garmin Connect",
  "com.sec.android.app.shealth": "Samsung Health",
  "com.fitbit.FitbitMobile": "Fitbit",
  "com.google.android.apps.fitness": "Google Fit",
  "com.strava": "Strava",
  "fi.polar.polarflow": "Polar Flow",
  "com.huami.watch.hmwatchmanager": "Zepp",
  "com.xiaomi.wearable": "Mi Fitness",
  "com.withings.wiscale2": "Withings",
  "com.ouraring.oura": "Oura",
};

/** The app's name as shown: Android's own, else a well-known one, else HEALTH_CONNECT. */
export function appNameOf(app: string, androidName: string | null): string {
  const said = (androidName ?? "").replace(/\u0000/g, "").trim();
  if (said !== "") return said.length > 60 ? said.slice(0, 60).trimEnd() : said;
  return Object.hasOwn(KNOWN_APPS, app) ? (KNOWN_APPS[app] ?? HEALTH_CONNECT) : HEALTH_CONNECT;
}
