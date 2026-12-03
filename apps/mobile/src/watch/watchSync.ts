// Runs from a watch through Health Connect (ROADMAP Stage 5 item 40a): somebody runs with only their watch, its app puts
// the run into Health Connect, and each time KWAZO opens, the runs not brought in yet are read and sent to the server,
// which keeps each once (`mostlyOverlaps` there: a run told twice, by two apps or by KWAZO and a watch, is kept once).
//
// Connected is the person's, never the phone's: Android lets the APP read Health Connect, and somebody else who signs in
// on the same phone would otherwise be handed the first person's runs. So each person presses Connect themselves, and
// their own file on the phone says so (`watch-runs-<id>.json`), with the runs already answered, so none is read twice.
// A run's id is worked out from the person and Health Connect's own id: sent again, from this phone or another, the
// server keeps one.
import * as Crypto from "expo-crypto";
import {
  APP_RUN_REFUSED,
  APP_RUNS_BACK_DAYS,
  APP_SESSIONS_MOST,
  HC_RUNNING_TREADMILL,
  HEALTH_CONNECT,
  WATCH_DONE_MOST,
  WATCH_NOT_BROUGHT_MOST,
  appNameOf,
  appRunName,
  appRunParts,
  appRunsInOrder,
  isAppRun,
  phoneAppRunSchema,
  phoneAppSessionsSchema,
  watchRunsFileSchema,
  type SaveAppRunRequest,
  type WatchRunsFile,
} from "@app/shared";
import type { Answer, Shape } from "../session/calls";
import type { Session } from "../session/session";
import type { TextStore } from "../screens/food/outbox";
import type { HealthNative } from "./healthNative";

/** Reading a run's sessions: the one permission without which nothing comes in. */
export const READ_EXERCISE = "android.permission.health.READ_EXERCISE";

/** How the phone stands with Health Connect for this person: it cannot ("none"); Health Connect is to be installed or
 *  updated ("update"); not connected ("off"); connected, but Android no longer lets KWAZO read their runs ("blocked");
 *  connected ("on"). "loading" until the person's file is read. */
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
  /** Another account has connected in this app on this phone: the phone's Health Connect may hold their runs, and the
   *  box says so before this person sets it up (round one, H3). */
  othersHere: boolean;
}

/** What sending one run came to. `later`: nothing could go now (no connection, signed out, too many at once, the server
 *  failing); tried again on the next look. */
export type AppRunSent = { kind: "added" } | { kind: "had" } | { kind: "refused"; message: string } | { kind: "later" };
export type AppRunSender = (run: SaveAppRunRequest) => Promise<AppRunSent>;

/** Said for a run Health Connect handed over in a shape the app could not read. */
export const COULD_NOT_READ = `This run couldn't be read from ${HEALTH_CONNECT}.`;

/** How long ago a look may be before coming back to the app looks again; "Check now" looks whenever pressed. */
export const LOOK_AGAIN_MS = 5 * 60_000;
/** An answered run is remembered this long past its start: Health Connect lets the app read 30 days back, no further. */
const REMEMBER_MS = (APP_RUNS_BACK_DAYS + 10) * 86_400_000;
type WatchFile = WatchRunsFile;
const EMPTY_FILE: WatchFile = { version: 1, connected: false, done: [], notBrought: [], last: null };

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
  /** Health Connect's own box; then, allowed, the last 30 days of runs come in. What Android allowed. */
  connect: () => Promise<"on" | "refused">;
  /** Reads and sends the runs not brought in yet: when the app opens or comes back (`force` false, at most each
   *  LOOK_AGAIN_MS), or on "Check now". How many were added; null where nothing was looked at. */
  bring: (force: boolean) => Promise<number | null>;
  /** KWAZO stops reading this person's runs. Runs already brought in stay. */
  disconnect: () => Promise<void>;
  /** Where Health Connect stands again, as the person comes back from Google Play or Health Connect's settings. */
  recheck: () => Promise<void>;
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
  now?: () => number;
  /** "Morning Run", for a run its app gave no name: the phone's own time. */
  nameByHour: (at: Date) => string;
  timeZone: () => string | null;
  /** Whether another account has connected in this app on this phone (`othersWatchedHere`). */
  othersHere?: () => boolean;
}): WatchRuns {
  const { userId, native, store, send } = opts;
  const now = opts.now ?? Date.now;
  let file: WatchFile = EMPTY_FILE;
  let view: WatchView = { phase: "loading", bringing: false, added: 0, last: null, notBrought: [], stopped: false, othersHere: false };
  let stopped = false;
  /** Read afresh after each wait: the person may have left meanwhile. */
  const left = (): boolean => stopped;
  /** A look under way: a second asked meanwhile looks at nothing. */
  let looking = false;
  const listeners = new Set<() => void>();
  const change = (next: Partial<WatchView>) => {
    view = { ...view, ...next };
    for (const listener of listeners) listener();
  };
  const write = async () => {
    const cutoff = now() - REMEMBER_MS;
    file = { ...file, done: file.done.filter(([, startMs]) => startMs >= cutoff).slice(-WATCH_DONE_MOST), notBrought: file.notBrought.slice(-WATCH_NOT_BROUGHT_MOST) };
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
    if (!file.connected) return "off";
    const granted = await native.granted().catch((): string[] => []);
    return granted.includes(READ_EXERCISE) ? "on" : "blocked";
  };

  const bring = async (force: boolean): Promise<number | null> => {
    if (stopped || native === null || looking) return null;
    if (!force && view.last !== null && now() - view.last.at < LOOK_AGAIN_MS) return null;
    looking = true;
    const phase = await phaseNow().catch((): WatchPhase => "none");
    if (phase !== view.phase) change({ phase });
    if (phase !== "on" || left()) {
      looking = false;
      return null;
    }
    change({ bringing: true, stopped: false });
    let added = 0;
    let stoppedShort = false;
    try {
      const to = now();
      const raw = await native.sessions(to - APP_RUNS_BACK_DAYS * 86_400_000, to);
      const done = new Set(file.done.map(([id]) => id));
      // The runs already answered are left out BEFORE the list is cut to the most: Health Connect lists the oldest
      // first, and a cut first read the same oldest at every look, never the newest (the re-check's N1).
      const fresh = Array.isArray(raw) ? raw.filter((one: unknown) => !answered(one, done)) : raw;
      const listed = phoneAppSessionsSchema.safeParse(Array.isArray(fresh) ? fresh.slice(0, APP_SESSIONS_MOST) : fresh);
      // A list that cannot be read, or one that reached the most (Android stops reading there, so newer runs may not
      // be in it), is said as a look cut short, never as "No new runs." (round one, L3).
      if (!listed.success || (Array.isArray(raw) && raw.length >= APP_SESSIONS_MOST)) stoppedShort = true;
      const own = native.ownApp();
      const runs = listed.success ? appRunsInOrder(listed.data.filter((s) => isAppRun(s, own) && !done.has(s.id))) : [];
      for (const header of runs) {
        if (left()) break;
        const raw = await native.session(header.id);
        // Gone since it was listed.
        if (raw === null) continue;
        const read = phoneAppRunSchema.safeParse(raw);
        if (!read.success) {
          // Said once, in the box, and never read again: the app's fault, never the person's.
          const name = appRunName(header.title, header.type === HC_RUNNING_TREADMILL, opts.nameByHour(new Date(header.startMs)));
          const app = appNameOf(header.app, header.appName);
          file = { ...file, done: [...file.done, [header.id, header.startMs]], notBrought: [...file.notBrought, { id: header.id, name, startMs: header.startMs, app, message: COULD_NOT_READ }] };
          continue;
        }
        const run = read.data;
        const parts = appRunParts(run);
        const name = appRunName(run.title, parts.treadmill, opts.nameByHour(new Date(run.startMs)));
        const app = appNameOf(run.app, run.appName);
        const zone = opts.timeZone();
        const body: SaveAppRunRequest = { runId: await appRunId(userId, run.id), name, app: { id: run.app, name: app }, ...parts, ...(zone === null ? {} : { timeZone: zone }) };
        const sent = await send(body);
        if (sent.kind === "later") {
          stoppedShort = true;
          break;
        }
        file = { ...file, done: [...file.done, [run.id, run.startMs]] };
        if (sent.kind === "added") added += 1;
        if (sent.kind === "refused") file = { ...file, notBrought: [...file.notBrought, { id: run.id, name, startMs: run.startMs, app, message: sent.message }] };
      }
    } catch {
      // Health Connect would not answer (taken back mid-look, too many reads): tried again next time.
      stoppedShort = true;
    }
    const last = { at: now(), added };
    file = { ...file, last };
    await write();
    looking = false;
    change({ bringing: false, last, stopped: stoppedShort, notBrought: file.notBrought, added: view.added + (added > 0 ? 1 : 0) });
    return added;
  };

  return {
    start: async () => {
      try {
        const text = await store.read();
        const kept = text === null ? null : watchRunsFileSchema.safeParse(JSON.parse(text));
        if (kept?.success === true) file = kept.data;
      } catch {
        // A file that cannot be read is a person not connected on this phone: they press Connect again, and no run is
        // kept twice.
      }
      let othersHere = false;
      try {
        othersHere = opts.othersHere?.() ?? false;
      } catch {
        // Never a reason to stop: the box says nothing about other accounts.
      }
      if (left()) return;
      change({ phase: await phaseNow(), last: file.last, notBrought: file.notBrought, othersHere });
    },
    view: () => view,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    connect: async () => {
      if (native === null) return "refused";
      const allowed = await native.ask().catch((): string[] => []);
      if (!allowed.includes(READ_EXERCISE)) {
        change({ phase: await phaseNow() });
        return "refused";
      }
      file = { ...file, connected: true };
      await write();
      change({ phase: "on" });
      await bring(true);
      return "on";
    },
    bring,
    disconnect: async () => {
      if (native !== null) await native.disconnect().catch(() => false);
      file = { ...file, connected: false };
      await write();
      change({ phase: await phaseNow() });
    },
    recheck: async () => {
      change({ phase: await phaseNow() });
    },
    stop: () => {
      stopped = true;
      listeners.clear();
    },
  };
}

/** Any reply, read here and not by the call. */
const anyReply: Shape<unknown> = { safeParse: (raw) => ({ success: true, data: raw }) };
const COULD_NOT = "This run couldn't be brought in.";
const refusedWords = new Set<string>(Object.values(APP_RUN_REFUSED));

/** Nothing can go now: no connection, a sign-in being renewed or gone, too many at once, or the server failing. */
const notNow = (answer: Answer<unknown>): boolean =>
  answer.kind === "no_answer" || (answer.kind === "refused" && (answer.status === 401 || answer.status === 429 || answer.status === 408 || answer.status === 425 || answer.status >= 500));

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
    if (notNow(answer) || answer.kind !== "refused") return { kind: "later" };
    // Deleted from Your runs, or the same run as one kept: the server has its answer, and the run stays out.
    if (answer.status === 410) return { kind: "had" };
    // The server's own words for a run it will not keep; a shape it would not read is the app's fault, never theirs.
    if (answer.status === 422 && refusedWords.has(answer.message)) return { kind: "refused", message: answer.message };
    return { kind: "refused", message: COULD_NOT };
  };
}
