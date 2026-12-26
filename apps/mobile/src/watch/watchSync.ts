// Runs from a watch through Health Connect (ROADMAP Stage 5 item 40a): somebody runs with only their watch, its app puts
// the run into Health Connect, and each time KWAZO opens, the runs not brought in yet are read and sent to the server,
// which keeps each once (`mostlyOverlaps` there: a run told twice, by two apps or by KWAZO and a watch, is kept once).
//
// Set up is the person's, never the phone's: Android lets the APP read Health Connect, and somebody else who signs in on
// the same phone would otherwise be handed the first person's runs. So each person sets it up themselves (one Set up for
// runs and steps since 40b, `healthLink.ts`), and their own file on the phone keeps the runs already answered
// (`watch-runs-<id>.json`), so none is read twice.
// A run's id is worked out from the person and Health Connect's own id: sent again, from this phone or another, the
// server keeps one.
//
// A watch run's map (40a-ii): Health Connect asks the person before it lets an app read another app's route, run by
// run, so a run can come in with no map. Show map on its page finds it again in this phone's Health Connect, by the same
// id (only a run THIS person brought in matches), opens Android's own box for it (or, where the person allowed every
// route in Health Connect, reads it straight away), and sends the run again with its route; kept in the person's file
// until the server has it.
import * as Crypto from "expo-crypto";
import {
  APP_RUN_REFUSED,
  APP_RUN_ROUTE_REFUSED,
  APP_RUNS_BACK_DAYS,
  APP_SESSIONS_MOST,
  HC_RUNNING,
  HC_RUNNING_TREADMILL,
  HEALTH_CONNECT,
  WATCH_DONE_MOST,
  WATCH_MAPS_MOST,
  WATCH_NOT_BROUGHT_MOST,
  appNameOf,
  appRunName,
  appRunParts,
  appRunRouteRequestSchema,
  appRunsInOrder,
  isAppRun,
  phoneAppRunSchema,
  phoneRouteSchema,
  readAppSessions,
  watchRunsFileSchema,
  type AppRunRouteRequest,
  type RunDetail,
  type SaveAppRunRequest,
  type WatchRunsFile,
} from "@app/shared";
import type { Shape } from "../session/calls";
import type { Session } from "../session/session";
import type { TextStore } from "../screens/food/outbox";
import type { HealthLink } from "./healthLink";
import type { HealthNative } from "./healthNative";
import { answerSays } from "./serverSays";

/** Reading a run's sessions: the one permission without which nothing comes in. */
export const READ_EXERCISE = "android.permission.health.READ_EXERCISE";
/** Reading how far each run was: without it a run with no route has no distance. */
export const READ_DISTANCE = "android.permission.health.READ_DISTANCE";

/** How the phone stands with Health Connect for this person: it cannot ("none"); Health Connect is to be installed or
 *  updated ("update"); not set up ("off"); set up, but Android does not let KWAZO read their runs ("blocked": the switch
 *  left off in Android's box, or turned off since); set up ("on"). "loading" until the person's files are read. */
export type WatchPhase = "loading" | "none" | "update" | "off" | "blocked" | "on";

/** A run not brought in, and why, as the box says it. */
export interface NotBrought {
  id: string;
  name: string;
  startMs: number;
  app: string;
  message: string;
}

export interface WatchView {
  phase: WatchPhase;
  /** Reading and sending now. */
  bringing: boolean;
  /** Bumped each time runs were added: lists of runs are read again. */
  added: number;
  /** The last look: when, and how many runs it added. */
  last: { at: number; added: number } | null;
  notBrought: NotBrought[];
  /** The last look stopped before its end (no connection, the server busy): said once, tried again on the next open. */
  stopped: boolean;
  /** Another account has set up Health Connect in this app on this phone: the phone's Health Connect may hold their
   *  runs, and the box says so before this person sets it up (round one, H3). */
  othersHere: boolean;
  /** Bumped each time a run's map reached the server (40a-ii): its page reads the run again. */
  mapped: number;
  /** The runs whose map the person allowed and the server has not yet. */
  maps: string[];
}

/** What sending one run came to. `later`: nothing could go now (no connection, signed out, too many at once, the server too
 *  busy); tried again on the next look. `failed`: the server failed on this one, or its answer said nothing of it: tried
 *  again on the next look too, and the others go meanwhile (40f, L5 and L6). */
export type AppRunSent = { kind: "added" } | { kind: "had" } | { kind: "refused"; message: string } | { kind: "failed" } | { kind: "later" };
export type AppRunSender = (run: SaveAppRunRequest) => Promise<AppRunSent>;

/** Where a run's map stands on this phone (40a-ii): nothing to ask ("none": not connected here, the run not in this
 *  phone's Health Connect, a treadmill, or its app shared no route); Show map, which opens Android's box ("ask", with
 *  `noRoute` where the last time it was opened no route came back, Android having closed KWAZO meanwhile too), or which
 *  reads the route straight away, the person having allowed every route in Health Connect ("ready", with `asked` where
 *  this run's page sent them to Health Connect's page to allow it), each with the run's Health Connect id; or allowed and
 *  kept on the phone until the server has it ("waiting"). */
export type MapState = { kind: "none" } | { kind: "ask"; healthId: string; noRoute: boolean } | { kind: "ready"; healthId: string; asked: boolean } | { kind: "waiting" };
/** What Show map, or sending a waiting map again, came to: the server has it ("added"); the person did not allow it in
 *  Android's box ("refused"); no route came with the run ("none"); kept on the phone, sent when the app is next online
 *  ("later"); not added, and why ("notAdded"); the run was deleted ("gone"). */
export type MapShown = { kind: "added" } | { kind: "refused" } | { kind: "none" } | { kind: "later" } | { kind: "full" } | { kind: "notAdded"; message: string } | { kind: "gone" };
/** What sending one map came to (`mapSender`); `failed` and `later` as a run's (`AppRunSent`): kept, and sent again. */
export type MapSent = { kind: "added" } | { kind: "gone" } | { kind: "refused"; message: string } | { kind: "failed" } | { kind: "later" };
export type MapSender = (runId: string, body: AppRunRouteRequest) => Promise<MapSent>;
/** The run as its page has it, for `mapState`. */
export type MapRun = Pick<RunDetail, "id" | "startedAt" | "fromApp" | "polyline" | "indoor">;

/** Said for a run the phone's health records (`store`: Google Health Connect, or Apple Health on an iPhone, 41f-i) handed
 *  over in a shape the app could not read. */
export const couldNotRead = (store: string): string => `This run couldn't be read from ${store}.`;
export const COULD_NOT_READ = couldNotRead(HEALTH_CONNECT);
/** Said for a map the server would not take, where it gave none of its own reasons. */
export const COULD_NOT_ADD_MAP = "This run's map couldn't be added.";

/** This many in a row that the phone could not read or the server failed on end a look: whatever is wrong is not theirs. */
export const FAILED_IN_A_ROW_MOST = 3;
/** Said for a run with no distance where Android does not let KWAZO read distances: what the person can put right. */
export const distanceOff = (store: string): string => `Allow Distance in ${store} to add this run.`;

/** How long ago a look may be before coming back to the app looks again; "Check now" looks whenever pressed. */
export const LOOK_AGAIN_MS = 5 * 60_000;
/** An answered run is remembered this long past its start: Health Connect lets the app read 30 days back, no further. */
const REMEMBER_MS = (APP_RUNS_BACK_DAYS + 10) * 86_400_000;
type WatchFile = WatchRunsFile;
const EMPTY_FILE: WatchFile = { version: 1, done: [], notBrought: [], last: null, maps: [], noRoute: null, allowing: null };
const DAY_MS = 86_400_000;

/** The run's id: from the person and Health Connect's own id, as a UUID (RFC 9562's version 8, made by its own rule),
 *  the same on every phone and every look. */
export async function appRunId(userId: string, healthId: string): Promise<string> {
  const bytes = new Uint8Array(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, new TextEncoder().encode(`kwazo-health-connect-run:${userId}:${healthId}`)));
  const hex = Array.from(bytes.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
  const variant = ((parseInt(hex.charAt(16), 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export interface WatchRuns {
  /** Reads the person's file and where Health Connect stands. */
  start: () => Promise<void>;
  view: () => WatchView;
  subscribe: (listener: () => void) => () => void;
  /** Set up, from the runs' box: Android's one box for runs and steps (`HealthLink.setUp`); then, runs allowed, the last
   *  30 days of runs come in. "blocked": set up, with runs left off in Android's box; "refused": nothing allowed. */
  connect: () => Promise<"on" | "blocked" | "refused">;
  /** Allow: Android's box for runs alone, where the person is set up and runs are not allowed. What came of it. */
  allow: () => Promise<"on" | "refused">;
  /** Reads and sends the runs not brought in yet: when the app opens or comes back (`force` false, at most each
   *  LOOK_AGAIN_MS), or on "Check now". How many were added; null where nothing was looked at. Asked while a look is under
   *  way, it waits for that one and answers what it added (40f, L7). */
  bring: (force: boolean) => Promise<number | null>;
  /** KWAZO stops reading Health Connect for this person, runs and steps alike (`HealthLink.disconnect`). Runs already
   *  brought in stay. */
  disconnect: () => Promise<void>;
  /** Where Health Connect stands again, as the person comes back from Google Play or Health Connect's settings. */
  recheck: () => Promise<void>;
  /** Where this run's map stands on this phone (40a-ii). */
  mapState: (run: MapRun) => Promise<MapState>;
  /** Show map: Android's own box for this run's route, then the run sent again with it. */
  showMap: (runId: string, healthId: string) => Promise<MapShown>;
  /** Kept before Health Connect's own page opens from this run's page: back with routes allowed, its map is added. */
  allowFor: (runId: string) => Promise<void>;
  /** Sends this run's waiting map again (Try again); null where none waits. */
  sendMap: (runId: string) => Promise<MapShown | null>;
  stop: () => void;
}

/** Whether one of Health Connect's sessions, not yet read through its schema, is a run already answered. */
function answered(session: unknown, done: ReadonlySet<string>): boolean {
  return typeof session === "object" && session !== null && "id" in session && typeof session.id === "string" && done.has(session.id);
}

export function createWatchRuns(opts: {
  userId: string;
  native: HealthNative | null;
  /** The person's own file on this phone (`watch-runs-<id>.json`). */
  store: TextStore;
  send: AppRunSender;
  /** Sends a run's map (40a-ii, `mapSender`). */
  sendMap: MapSender;
  now?: () => number;
  /** "Morning Run", for a run its app gave no name: the phone's own time. */
  nameByHour: (at: Date) => string;
  timeZone: () => string | null;
  /** Whether this person set up Health Connect on this phone: one Set up for runs and steps (`healthLink.ts`). */
  link: HealthLink;
  /** Whether another account has set up Health Connect in this app on this phone (`othersWatchedHere`). */
  othersHere?: () => boolean;
  /** What the phone's health records are called, as a run not read says it (`healthStoreName`): Google Health Connect
   *  unless said. */
  storeName?: string;
}): WatchRuns {
  const { userId, native, store, send } = opts;
  const storeName = opts.storeName ?? HEALTH_CONNECT;
  const notRead = couldNotRead(storeName);
  const now = opts.now ?? Date.now;
  let file: WatchFile = EMPTY_FILE;
  let view: WatchView = { phase: "loading", bringing: false, added: 0, last: null, notBrought: [], stopped: false, othersHere: false, mapped: 0, maps: [] };
  const { link } = opts;
  let stopped = false;
  /** This box's own Set up is under way: it brings the runs in itself, so the link's word of it is not acted on twice. */
  let connecting = false;
  /** Started: what the person's set up says when this starts is read by `start` itself; only a later change is acted on. */
  let ready = false;
  /** Read afresh after each wait: the person may have left meanwhile. */
  const left = (): boolean => stopped;
  /** The look under way, and what it will answer. */
  let looking: Promise<number | null> | null = null;
  const listeners = new Set<() => void>();
  const change = (next: Partial<WatchView>) => {
    view = { ...view, ...next };
    for (const listener of listeners) listener();
  };
  const write = async () => {
    // Signed out: the file may be the next sign-in's by now, and this look's word of it is old (40f, L9).
    if (stopped) return;
    const cutoff = now() - REMEMBER_MS;
    file = {
      ...file,
      done: file.done.filter(([, startMs]) => startMs >= cutoff).slice(-WATCH_DONE_MOST),
      notBrought: file.notBrought.slice(-WATCH_NOT_BROUGHT_MOST),
      maps: file.maps.slice(-WATCH_MAPS_MOST),
    };
    try {
      await store.write(JSON.stringify(file));
    } catch {
      // Held in memory: written again with the next look. A run not remembered is only read again, and kept once.
    }
  };

  /** Where Health Connect stands for this person now. */
  const phaseNow = async (): Promise<WatchPhase> => {
    if (native === null) return "none";
    const status = native.status();
    if (status === "none") return "none";
    if (status !== "available") return "update";
    if (link.view().connected === null) return "loading";
    if (link.view().connected !== true) return "off";
    const granted: unknown = await native.granted().catch((): string[] => []);
    return Array.isArray(granted) && granted.includes(READ_EXERCISE) ? "on" : "blocked";
  };

  // ── A watch run's map (40a-ii) ──

  /** Sends one map, and keeps it until the server has it or turns it away. `stop`: nothing can go now, the others too. */
  const sendOne = async (runId: string, body: AppRunRouteRequest): Promise<{ shown: MapShown; stop: boolean }> => {
    const sent = await opts.sendMap(runId, body).catch((): MapSent => ({ kind: "later" }));
    if (sent.kind === "later" || sent.kind === "failed") return { shown: { kind: "later" }, stop: sent.kind === "later" };
    file = { ...file, maps: file.maps.filter((m) => m.runId !== runId) };
    await write();
    change({ maps: file.maps.map((m) => m.runId), ...(sent.kind === "added" ? { mapped: view.mapped + 1 } : {}) });
    return { shown: sent.kind === "refused" ? { kind: "notAdded", message: sent.message } : { kind: sent.kind }, stop: false };
  };

  /** Sends the maps waiting (or only `only`'s), oldest first, until nothing can go now; one the server fails on holds up
   *  none after it (the re-check of 40f, N2). What the last came to; null where none waited. A map the app can no longer read is let go: the person presses Show map again. */
  const sendMaps = async (only: string | null): Promise<MapShown | null> => {
    let last: MapShown | null = null;
    for (const waiting of [...file.maps]) {
      if (left()) break;
      if (only !== null && waiting.runId !== only) continue;
      const body = appRunRouteRequestSchema.safeParse(waiting.body);
      if (!body.success || body.data.runId !== waiting.runId) {
        file = { ...file, maps: file.maps.filter((m) => m !== waiting) };
        await write();
        change({ maps: file.maps.map((m) => m.runId) });
        continue;
      }
      const { shown, stop } = await sendOne(waiting.runId, body.data);
      last = shown;
      if (stop) break;
    }
    return last;
  };

  const mapState = async (run: MapRun): Promise<MapState> => {
    if (file.maps.some((m) => m.runId === run.id)) return { kind: "waiting" };
    if (stopped || native === null || run.fromApp === null || run.polyline !== null || run.indoor) return { kind: "none" };
    const phase = await phaseNow().catch((): WatchPhase => "none");
    const startMs = Date.parse(run.startedAt);
    if (phase !== "on" || !Number.isFinite(startMs)) return { kind: "none" };
    try {
      // Health Connect lists by when a session began; a day either side holds it, whatever the phone's clock did.
      const listed = readAppSessions(await native.sessions(startMs - DAY_MS, startMs + DAY_MS));
      if (listed === null) return { kind: "none" };
      const own = native.ownApp();
      for (const s of listed.sessions) {
        if (!isAppRun(s, own) || s.type !== HC_RUNNING || s.route === "none") continue;
        // Only a run THIS person brought in has this id: another person's runs on a shared phone never match.
        if ((await appRunId(userId, s.id)) === run.id) {
          return s.route === "data" ? { kind: "ready", healthId: s.id, asked: file.allowing === run.id } : { kind: "ask", healthId: s.id, noRoute: file.noRoute === s.id };
        }
      }
    } catch {
      // Health Connect would not answer: nothing to ask now.
    }
    return { kind: "none" };
  };

  const showMap = async (runId: string, healthId: string): Promise<MapShown> => {
    if (stopped || native === null) return { kind: "none" };
    // The map asked for from Health Connect's page is being asked for now: never again by itself, whatever comes of it.
    if (file.allowing === runId) {
      file = { ...file, allowing: null };
      await write();
    }
    // As many maps wait as the file keeps: they go first, and where they cannot, Android's box is not opened, since a
    // route it hands over could not be kept (it hands each over once).
    const othersWaiting = () => file.maps.filter((m) => m.runId !== runId).length;
    if (othersWaiting() >= WATCH_MAPS_MOST) await sendMaps(null).catch(() => null);
    if (othersWaiting() >= WATCH_MAPS_MOST) return { kind: "full" };
    let raw: unknown;
    try {
      raw = await native.session(healthId);
    } catch {
      return { kind: "notAdded", message: notRead };
    }
    // Gone from Health Connect since the page looked.
    if (raw === null) return { kind: "none" };
    const read = phoneAppRunSchema.safeParse(raw);
    if (!read.success) return { kind: "notAdded", message: notRead };
    const run = read.data;
    // The run this person brought in, and none other (the job's worst thing: a route on another person's run).
    if (run.type !== HC_RUNNING || (await appRunId(userId, run.id)) !== runId) return { kind: "none" };
    let points = run.route === "data" ? run.points : [];
    if (points.length < 2) {
      if (run.route !== "consent") return { kind: "none" };
      let asked: unknown = null;
      // Written before the box opens: on a phone short of memory Android may close KWAZO while it is up, and the answer
      // never comes back; opened again, the run's page says so.
      file = { ...file, noRoute: healthId };
      await write();
      try {
        asked = await native.askRoute(healthId);
      } catch {
        // The box would not open: as if it was closed.
      }
      const route = phoneRouteSchema.safeParse(asked);
      if (!route.success) return { kind: "notAdded", message: notRead };
      if (route.data === null) return { kind: "refused" };
      points = route.data;
    }
    if (file.noRoute === healthId) {
      file = { ...file, noRoute: null };
      await write();
    }
    // Signed out while the box was up: nothing is kept or sent for them now.
    if (left()) return { kind: "none" };
    const parts = appRunParts({ ...run, points });
    if (parts.points.length < 2) return { kind: "none" };
    const zone = opts.timeZone();
    const body = appRunRouteRequestSchema.safeParse({
      runId,
      name: appRunName(run.title, parts.treadmill, opts.nameByHour(new Date(run.startMs))),
      app: { id: run.app, name: appNameOf(run.app, run.appName) },
      ...parts,
      ...(zone === null ? {} : { timeZone: zone }),
    });
    if (!body.success) return { kind: "notAdded", message: COULD_NOT_ADD_MAP };
    file = { ...file, maps: [...file.maps.filter((m) => m.runId !== runId), { runId, body: body.data }].slice(-WATCH_MAPS_MOST) };
    await write();
    change({ maps: file.maps.map((m) => m.runId) });
    return (await sendOne(runId, body.data)).shown;
  };

  /** The list of runs not brought in, with this one's line as it is now, or with none. */
  const saidOf = (id: string, line: Omit<WatchFile["notBrought"][number], "id"> | null) => {
    const others = file.notBrought.filter((one) => one.id !== id);
    file = { ...file, notBrought: line === null ? others : [...others, { id, ...line }] };
  };

  const look = async (): Promise<number | null> => {
    // The maps the person allowed while the server could not take them go first, whether or not KWAZO still reads
    // Health Connect: they were read already.
    await sendMaps(null).catch(() => null);
    const phase = await phaseNow().catch((): WatchPhase => "none");
    if (phase !== view.phase) change({ phase });
    if (phase !== "on" || native === null || left()) return null;
    change({ bringing: true, stopped: false });
    let added = 0;
    let had = 0;
    let stoppedShort = false;
    let failedInARow = 0;
    /** One that could not be read, or that the server failed on: the look goes on with the others. True: too many in a row. */
    const failed = (): boolean => {
      stoppedShort = true;
      failedInARow += 1;
      return failedInARow >= FAILED_IN_A_ROW_MOST;
    };
    try {
      const to = now();
      const raw = await native.sessions(to - APP_RUNS_BACK_DAYS * 86_400_000, to);
      const done = new Set(file.done.map(([id]) => id));
      // The runs already answered are left out BEFORE the list is cut to the most: Health Connect lists the oldest
      // first, and a cut first read the same oldest at every look, never the newest (the re-check's N1).
      const listed = readAppSessions(Array.isArray(raw) ? raw.filter((one: unknown) => !answered(one, done)) : raw);
      // A list that cannot be read, or one that reached the most (Android stops reading there, so newer runs may not
      // be in it), is said as a look cut short, never as "No new runs." (round one, L3).
      if (listed === null || listed.unread || (Array.isArray(raw) && raw.length >= APP_SESSIONS_MOST)) stoppedShort = true;
      const own = native.ownApp();
      const runs = listed === null ? [] : appRunsInOrder(listed.sessions.filter((s) => isAppRun(s, own) && !done.has(s.id)));
      const granted: unknown = runs.length === 0 ? [] : await native.granted().catch((): string[] => []);
      // Android says which kinds it lets KWAZO read; Apple never does (`unasked` is an iPhone's alone).
      const distanceOffHere = native.unasked === undefined && Array.isArray(granted) && granted.includes(READ_EXERCISE) && !granted.includes(READ_DISTANCE);
      for (const header of runs) {
        if (left()) break;
        let raw: unknown;
        try {
          raw = await native.session(header.id);
        } catch {
          // Health Connect would not hand this one over now.
          if (failed()) break;
          continue;
        }
        // Gone since it was listed.
        if (raw === null) continue;
        const read = phoneAppRunSchema.safeParse(raw);
        if (!read.success) {
          // Said once, in the box, and never read again: the app's fault, never the person's.
          const name = appRunName(header.title, header.type === HC_RUNNING_TREADMILL, opts.nameByHour(new Date(header.startMs)));
          file = { ...file, done: [...file.done, [header.id, header.startMs]] };
          saidOf(header.id, { name, startMs: header.startMs, app: appNameOf(header.app, header.appName), message: notRead, waits: false });
          continue;
        }
        const run = read.data;
        const parts = appRunParts(run);
        const name = appRunName(run.title, parts.treadmill, opts.nameByHour(new Date(run.startMs)));
        const app = appNameOf(run.app, run.appName);
        // No route, and no distance yet: Distance may be switched off, or its app may save the distance after the run. The
        // server would keep nothing of it, so it is not sent; it is read again at each look until it has one (40f, H3).
        if (parts.points.length < 2 && (parts.distanceM ?? 0) <= 0) {
          saidOf(run.id, { name, startMs: run.startMs, app, message: distanceOffHere ? distanceOff(storeName) : APP_RUN_REFUSED.no_distance, waits: true });
          continue;
        }
        const zone = opts.timeZone();
        const body: SaveAppRunRequest = { runId: await appRunId(userId, run.id), name, app: { id: run.app, name: app }, ...parts, ...(zone === null ? {} : { timeZone: zone }) };
        const sent = await send(body);
        if (sent.kind === "later") {
          stoppedShort = true;
          break;
        }
        if (sent.kind === "failed") {
          if (failed()) break;
          continue;
        }
        failedInARow = 0;
        file = { ...file, done: [...file.done, [run.id, run.startMs]] };
        if (sent.kind === "added") added += 1;
        if (sent.kind === "had") had += 1;
        saidOf(run.id, sent.kind === "refused" ? { name, startMs: run.startMs, app, message: sent.message, waits: false } : null);
      }
    } catch {
      // Health Connect would not answer (taken back mid-look, too many reads): tried again next time.
      stoppedShort = true;
    }
    const last = { at: now(), added };
    file = { ...file, last };
    await write();
    // One the server had already may be one whose reply was lost: the lists are read again for it too (40f, L8).
    change({ bringing: false, last, stopped: stoppedShort, notBrought: file.notBrought, added: view.added + (added + had > 0 ? 1 : 0) });
    return added;
  };

  const bring = async (force: boolean): Promise<number | null> => {
    while (looking !== null) {
      const came = await looking;
      // One that looked at nothing (runs not allowed as it began) is no answer to a press: looked again below.
      if (came !== null || !force) return came;
    }
    if (stopped || native === null) return null;
    // A last look later than now was a clock that ran ahead: no reason to wait for it (40f, L4).
    const since = view.last === null ? null : now() - view.last.at;
    if (!force && since !== null && since >= 0 && since < LOOK_AGAIN_MS) return null;
    looking = look().finally(() => {
      looking = null;
    });
    return await looking;
  };

  // Set up or disconnected from the Steps box or Settings: where runs stand now, and, set up, the runs come in.
  const unlink = link.subscribe(() => {
    if (connecting || stopped || !ready) return;
    void (async () => {
      change({ phase: await phaseNow().catch((): WatchPhase => "none") });
      await bring(true);
    })();
  });

  return {
    start: async () => {
      try {
        const text = await store.read();
        const kept = text === null ? null : watchRunsFileSchema.safeParse(JSON.parse(text));
        if (kept?.success === true) {
          // A run with no distance that a copy of the app from before settled for good is read again (40f, H3).
          const waiting = new Set(kept.data.notBrought.filter((one) => one.waits ?? one.message === APP_RUN_REFUSED.no_distance).map((one) => one.id));
          file = { ...kept.data, done: kept.data.done.filter(([id]) => !waiting.has(id)) };
        }
      } catch {
        // A file that cannot be read: its runs are read again, and the server keeps each once.
      }
      let othersHere = false;
      try {
        othersHere = opts.othersHere?.() ?? false;
      } catch {
        // Never a reason to stop: the box says nothing about other accounts.
      }
      await link.start();
      if (left()) return;
      ready = true;
      change({ phase: await phaseNow(), last: file.last, notBrought: file.notBrought, othersHere, maps: file.maps.map((m) => m.runId) });
    },
    view: () => view,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    connect: async () => {
      if (native === null || stopped) return "refused";
      connecting = true;
      const answer = await link.setUp().finally(() => {
        connecting = false;
      });
      const phase = await phaseNow().catch((): WatchPhase => "none");
      change({ phase });
      if (answer === "refused") return "refused";
      if (phase !== "on") return "blocked";
      await bring(true);
      return "on";
    },
    allow: async () => {
      // A Disconnect waiting for KWAZO to close: Android would answer with what it is about to take back.
      if (native === null || stopped || link.needsRestart()) return "refused";
      const allowed: unknown = await native.ask().catch((): string[] => []);
      const phase = await phaseNow().catch((): WatchPhase => "none");
      change({ phase });
      if (!Array.isArray(allowed) || !allowed.includes(READ_EXERCISE) || phase !== "on") return "refused";
      await bring(true);
      return "on";
    },
    bring,
    disconnect: async () => {
      await link.disconnect();
      change({ phase: await phaseNow().catch((): WatchPhase => "none") });
    },
    recheck: async () => {
      change({ phase: await phaseNow().catch((): WatchPhase => "none") });
    },
    mapState,
    showMap,
    allowFor: async (runId) => {
      if (stopped) return;
      file = { ...file, allowing: runId };
      await write();
    },
    sendMap: async (runId) => await sendMaps(runId),
    stop: () => {
      stopped = true;
      listeners.clear();
      unlink();
    },
  };
}

/** Any reply, read here and not by the call. */
const anyReply: Shape<unknown> = { safeParse: (raw) => ({ success: true, data: raw }) };
const COULD_NOT = "This run couldn't be added.";
const refusedWords = new Set<string>(Object.values(APP_RUN_REFUSED));


const routeRefusedWords = new Set<string>(Object.values(APP_RUN_ROUTE_REFUSED));

/** Sends a run's map as `ownerId` only (40a-ii), as their runs are sent: asked while somebody else is signed in, nothing
 *  goes. Sent again, the server answers with the run as it stands. */
export function mapSender(session: Session, ownerId: string): MapSender {
  return async (runId, body) => {
    const state = session.state();
    if (state.kind !== "in" || state.user.id !== ownerId) return { kind: "later" };
    const answer = await session.signedIn({ method: "PUT", path: `/v1/geo/runs/${runId}/route`, body, waitMs: 60_000 }, anyReply);
    if (answer.kind === "ok") return { kind: "added" };
    // Kept on the phone unless the server's answer is about this very map: Android hands a route over once (40f, L6).
    const says = answerSays(answer);
    if (says !== "refused" || answer.kind !== "refused") return { kind: says === "failed" ? "failed" : "later" };
    // Deleted from Your runs, on this phone or another.
    if (answer.status === 404) return { kind: "gone" };
    if (answer.status === 422 && routeRefusedWords.has(answer.message)) return { kind: "refused", message: answer.message };
    return { kind: "refused", message: COULD_NOT_ADD_MAP };
  };
}

/** Sends as `ownerId` only, as their saved runs are sent (`runSender`): asked while somebody else is signed in, nothing
 *  goes. */
export function appRunSender(session: Session, ownerId: string): AppRunSender {
  return async (run) => {
    const state = session.state();
    if (state.kind !== "in" || state.user.id !== ownerId) return { kind: "later" };
    const answer = await session.signedIn({ method: "POST", path: "/v1/geo/runs/from-app", body: run, key: run.runId, waitMs: 60_000 }, anyReply);
    if (answer.kind === "ok") {
      // A 2xx is answered only once the server has it, whatever else its words say: "created" is a run added, and a
      // repeat or a run told by another app is one it had.
      const data: unknown = answer.data;
      const created = typeof data === "object" && data !== null && "status" in data && data.status === "created";
      return created ? { kind: "added" } : { kind: "had" };
    }
    const says = answerSays(answer);
    if (says !== "refused" || answer.kind !== "refused") return { kind: says === "failed" ? "failed" : "later" };
    // Deleted from Your runs, or the same run as one kept: the server has its answer, and the run stays out.
    if (answer.status === 410) return { kind: "had" };
    // The server's own words for a run it will not keep; a shape it would not read is the app's fault, never theirs.
    if (answer.status === 422 && refusedWords.has(answer.message)) return { kind: "refused", message: answer.message };
    return { kind: "refused", message: COULD_NOT };
  };
}
