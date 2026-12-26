// Gym workouts from a watch through Google Health Connect (ROADMAP Stage 5 item 40d): somebody trains at the gym with
// their watch recording it, its app puts the session into Health Connect (Strength training, HIIT, Yoga, ...), and each
// time KWAZO opens (at most every few minutes) the gym workouts of the last 30 days not sent yet are read and sent, one
// at a time. The server keeps each once (one workout told twice, by two apps, by KWAZO and a watch, or as a run, is kept
// once) and shows it on Today and in Progress's Calendar.
//
// They come in under the same Android switch as runs, Exercise, and the same one Set up (`healthLink.ts`): Set up is the
// person's, never the phone's, so somebody else who signs in on the same phone is sent none of them until they set it up
// themselves. Their own file keeps the sessions already answered (`watch-workouts-<id>.json`), so none is sent twice. A
// workout's id is worked out from the person and Health Connect's own id: sent again, from this phone or another, the
// server keeps one.
import * as Crypto from "expo-crypto";
import {
  APP_RUNS_BACK_DAYS,
  WATCH_WORKOUTS_DONE_MOST,
  appNameOf,
  appWorkoutName,
  appWorkoutParts,
  isAppGymWorkout,
  phoneAppRunSchema,
  readAppSessions,
  saveAppWorkoutRequestSchema,
  watchWorkoutsFileSchema,
  type SaveAppWorkoutRequest,
  type WatchWorkoutsFile,
} from "@app/shared";
import type { Shape } from "../session/calls";
import type { Session } from "../session/session";
import type { TextStore } from "../screens/food/outbox";
import type { HealthLink } from "./healthLink";
import type { HealthNative } from "./healthNative";
import { answerSays } from "./serverSays";
import { FAILED_IN_A_ROW_MOST, READ_EXERCISE } from "./watchSync";

export interface WorkoutsView {
  /** Bumped each time a workout was added, or one was deleted on this phone: Today and the Calendar read again. */
  changed: number;
}

/** What sending one workout came to: kept ("added"); kept by an earlier send ("had"); the server has its answer and it stays
 *  as it is ("settled": the same as one the person has, deleted, or one it will not keep); the server failed on this one, or
 *  said nothing of it ("failed"); nothing could go now ("later"). The last two are tried again on the next look. */
export type WorkoutSent = { kind: "added" } | { kind: "had" } | { kind: "settled" } | { kind: "failed" } | { kind: "later" };
export type WorkoutSender = (workout: SaveAppWorkoutRequest) => Promise<WorkoutSent>;

/** Coming back to the app reads again at most this often. */
export const LOOK_AGAIN_MS = 5 * 60_000;
const DAY_MS = 86_400_000;
/** A session answered is remembered this long past its start: Health Connect lets the app read 30 days back, no further. */
const REMEMBER_MS = (APP_RUNS_BACK_DAYS + 10) * DAY_MS;
const EMPTY_FILE: WatchWorkoutsFile = { version: 1, done: [], last: null };

/** The workout's id: from the person and Health Connect's own id, as a UUID (RFC 9562's version 8, made by its own rule),
 *  the same on every phone and every look. */
export async function appWorkoutId(userId: string, healthId: string): Promise<string> {
  const bytes = new Uint8Array(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, new TextEncoder().encode(`kwazo-health-connect-workout:${userId}:${healthId}`)));
  const hex = Array.from(bytes.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
  const variant = ((parseInt(hex.charAt(16), 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** Whether one of Health Connect's sessions, not yet read through its schema, was answered already. */
function answered(session: unknown, done: ReadonlySet<string>): boolean {
  return typeof session === "object" && session !== null && "id" in session && typeof session.id === "string" && done.has(session.id);
}

export interface WatchWorkouts {
  /** Reads the person's file, then their gym workouts. */
  start: () => Promise<void>;
  view: () => WorkoutsView;
  subscribe: (listener: () => void) => () => void;
  /** Reads and sends the gym workouts not sent: `force`, or at most every LOOK_AGAIN_MS. */
  read: (force: boolean) => Promise<void>;
  /** One was deleted on its page: Today and the Calendar read again. */
  changed: () => void;
  stop: () => void;
}

export function createWatchWorkouts(opts: {
  userId: string;
  native: HealthNative | null;
  /** The person's own file on this phone (`watch-workouts-<id>.json`). */
  store: TextStore;
  send: WorkoutSender;
  now?: () => number;
  timeZone: () => string | null;
  /** Whether this person set up Health Connect on this phone (`healthLink.ts`). */
  link: HealthLink;
}): WatchWorkouts {
  const { userId, native, store, link } = opts;
  const now = opts.now ?? (() => Date.now());
  let file: WatchWorkoutsFile = EMPTY_FILE;
  let view: WorkoutsView = { changed: 0 };
  let stopped = false;
  /** Started: only a change of set up after the start is acted on. */
  let ready = false;
  /** A read under way: a second asked meanwhile reads nothing. */
  let reading = false;
  let lastRead = Number.NEGATIVE_INFINITY;
  const listeners = new Set<() => void>();
  /** Whether the person left (signed out) while the phone was waiting on Health Connect, the file or the server. */
  const left = () => stopped;
  const change = (next: Partial<WorkoutsView>) => {
    if (stopped) return;
    view = { ...view, ...next };
    for (const listener of listeners) listener();
  };
  const write = async () => {
    if (stopped) return;
    const cutoff = now() - REMEMBER_MS;
    file = { ...file, done: file.done.filter(([, startMs]) => startMs >= cutoff).slice(-WATCH_WORKOUTS_DONE_MOST) };
    try {
      await store.write(JSON.stringify(file));
    } catch {
      // Held in memory: written again with the next send. A workout not remembered is only sent again, and kept once.
    }
  };
  const remember = (healthId: string, startMs: number) => {
    file = { ...file, done: [...file.done, [healthId, startMs]] };
  };

  /** Set up by this person, and Android lets KWAZO read their sessions. */
  const allowed = async (): Promise<boolean> => {
    if (native === null || native.status() !== "available") return false;
    if (link.view().connected !== true) return false;
    const granted: unknown = await native.granted().catch((): string[] => []);
    return Array.isArray(granted) && granted.includes(READ_EXERCISE);
  };

  const read = async (force: boolean): Promise<void> => {
    if (stopped || native === null || reading) return;
    if (!force && now() - lastRead < LOOK_AGAIN_MS) return;
    reading = true;
    try {
      if (!(await allowed().catch(() => false)) || left()) return;
      const readAt = now();
      let raw: unknown;
      try {
        raw = await native.sessions(readAt - APP_RUNS_BACK_DAYS * DAY_MS, readAt);
      } catch {
        // Health Connect would not answer: tried again on the next look.
        return;
      }
      lastRead = readAt;
      const done = new Set(file.done.map(([id]) => id));
      // Those answered already are left out BEFORE the list is cut to the most, as runs' are (40a's re-check, N1).
      const listed = readAppSessions(Array.isArray(raw) ? raw.filter((one: unknown) => !answered(one, done)) : raw);
      if (listed === null) return;
      const own = native.ownApp();
      const workouts = listed.sessions.filter((s) => isAppGymWorkout(s, own) && !done.has(s.id)).sort((a, b) => a.startMs - b.startMs || (a.id < b.id ? -1 : 1));
      let added = 0;
      let had = 0;
      let failedInARow = 0;
      for (const header of workouts) {
        if (left()) break;
        let whole: unknown;
        try {
          whole = await native.session(header.id);
        } catch {
          // Health Connect would not hand this one over: tried again on the next look, the others meanwhile (40f, L5).
          failedInARow += 1;
          if (failedInARow >= FAILED_IN_A_ROW_MOST) break;
          continue;
        }
        // Gone since it was listed.
        if (whole === null) continue;
        const session = phoneAppRunSchema.safeParse(whole);
        // A session the app cannot read, or one that is no gym workout once read whole, is never read again: the app's
        // fault, never the person's.
        if (!session.success || !isAppGymWorkout(session.data, own)) {
          remember(header.id, header.startMs);
          await write();
          continue;
        }
        const s = session.data;
        const zone = opts.timeZone();
        const body = saveAppWorkoutRequestSchema.safeParse({
          workoutId: await appWorkoutId(userId, s.id),
          kind: s.type,
          name: appWorkoutName(s.title, s.type),
          app: { id: s.app, name: appNameOf(s.app, s.appName) },
          ...appWorkoutParts(s),
          ...(zone === null ? {} : { timeZone: zone }),
        });
        if (!body.success) {
          remember(s.id, s.startMs);
          await write();
          continue;
        }
        if (left()) break;
        const sent = await opts.send(body.data).catch((): WorkoutSent => ({ kind: "later" }));
        if (sent.kind === "later" || left()) break;
        if (sent.kind === "failed") {
          failedInARow += 1;
          if (failedInARow >= FAILED_IN_A_ROW_MOST) break;
          continue;
        }
        failedInARow = 0;
        if (sent.kind === "added") added += 1;
        if (sent.kind === "had") had += 1;
        remember(s.id, s.startMs);
        await write();
      }
      file = { ...file, last: { at: readAt, added } };
      await write();
      // One the server had already may be one whose reply was lost: Today and the Calendar read again for it too (40f, L8).
      if (added + had > 0) change({ changed: view.changed + 1 });
    } finally {
      reading = false;
    }
  };

  // Set up or disconnected anywhere (the Steps box, Runs from a watch, Body or Settings): read now.
  const unlink = link.subscribe(() => {
    if (stopped || !ready) return;
    void read(true);
  });

  return {
    start: async () => {
      try {
        const text = await store.read();
        const kept = text === null ? null : watchWorkoutsFileSchema.safeParse(JSON.parse(text));
        if (kept?.success === true) file = kept.data;
      } catch {
        // A file that cannot be read: each workout in the window is sent again, and the server keeps each once.
      }
      await link.start();
      if (left()) return;
      ready = true;
      await read(true);
    },
    view: () => view,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    read,
    changed: () => {
      change({ changed: view.changed + 1 });
    },
    stop: () => {
      stopped = true;
      listeners.clear();
      unlink();
    },
  };
}

/** Any reply, read here and not by the call. */
const anyReply: Shape<unknown> = { safeParse: (raw) => ({ success: true, data: raw }) };

/** Sends as `ownerId` only: asked while somebody else is signed in, nothing goes. A refusal of the workout
 *  itself, which the app cannot fix by sending again (its own fault), is taken as answered, so it is not sent at every look. */
export function workoutSender(session: Session, ownerId: string): WorkoutSender {
  return async (workout) => {
    const state = session.state();
    if (state.kind !== "in" || state.user.id !== ownerId) return { kind: "later" };
    const answer = await session.signedIn({ method: "POST", path: "/v1/training/app-workouts", body: workout, key: workout.workoutId, waitMs: 30_000 }, anyReply);
    if (answer.kind === "ok") {
      const data: unknown = answer.data;
      const status = typeof data === "object" && data !== null && "status" in data ? data.status : null;
      return { kind: status === "added" || status === "had" ? status : "settled" };
    }
    const says = answerSays(answer);
    return { kind: says === "refused" ? "settled" : says === "failed" ? "failed" : "later" };
  };
}
