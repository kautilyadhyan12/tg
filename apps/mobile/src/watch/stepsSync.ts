// Steps through Health Connect (ROADMAP Stage 5 item 40b): on Android 14 and later Health Connect counts the phone's own
// steps, once an app may read them, and holds a watch's. The Running page's box shows each day's total as Health Connect
// gives it (`stepDays`, its own total, a step counted once whichever app saw it), and the days that changed since the
// server last took them are sent, at most every few minutes, so steps outlast this phone.
//
// Set up is the person's, never the phone's: Android lets the APP read Health Connect, and the phone's steps are whoever
// carried it. So each person sets it up themselves (one Set up for runs and steps, `healthLink.ts`), and somebody else
// who signs in on the same phone sees no steps until they set it up. Their own file keeps the days the server last took
// (`steps-<id>.json`).
import {
  STEP_DAYS_KEEP_DAYS,
  STEP_DAYS_READ,
  STEPS_DAY_MOST,
  phoneStepDaysSchema,
  stepDaysResponseSchema,
  stepsFileSchema,
  type PhoneStepDays,
  type StepDaysRequest,
  type StepsFile,
} from "@app/shared";
import type { Shape } from "../session/calls";
import type { Session } from "../session/session";
import type { TextStore } from "../screens/food/outbox";
import type { HealthLink } from "./healthLink";
import type { HealthNative } from "./healthNative";
import { answerSays } from "./serverSays";

/** Reading the person's steps: the one permission steps need. */
export const READ_STEPS = "android.permission.health.READ_STEPS";

/** How the phone stands with steps for this person: it cannot count them ("none": no Health Connect, or Android 13 and
 *  older); Health Connect is to be updated ("update"); not set up ("off"); set up, but Android does not let KWAZO read
 *  them ("blocked": the switch left off in Android's box, or turned off since); set up ("on"). "loading" until the
 *  person's files are read. */
export type StepsPhase = "loading" | "none" | "update" | "off" | "blocked" | "on";

export interface StepsView {
  phase: StepsPhase;
  /** Each day's total as Health Connect last gave it, oldest first; null until it has been read. */
  days: PhoneStepDays | null;
  /** The phone's day `days` was read on: yesterday's reading says nothing of today (43h's round one, L1). */
  readOn: string | null;
  /** The last read failed (Health Connect would not answer): said once, with Try again. */
  failed: boolean;
  /** Another account has set up Health Connect in this app on this phone: the phone's steps may be theirs. */
  othersHere: boolean;
}

/** What sending the changed days came to: the server has them ("sent"; `taken`, where it held some from a reading taken
 *  later: the days that stand as sent, the others going again), or nothing could go now ("later"). */
export type StepsSent = { kind: "sent"; taken?: readonly string[] } | { kind: "later" };
export type StepsSender = (body: StepDaysRequest) => Promise<StepsSent>;

/** Reading again when the Running page is shown or the app comes back: at most this often. */
export const READ_AGAIN_MS = 60_000;
/** Today's total changes with every walk: it is sent again at most this often. A past day that changed (a watch's steps
 *  arriving later) goes with the next read. */
export const SEND_AGAIN_MS = 5 * 60_000;
const DAY_MS = 86_400_000;
const EMPTY_FILE: StepsFile = { version: 1, sent: [], sentAt: null };

/** The calendar day the phone names `at`, in its own time zone. */
export function phoneDay(at: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${String(at.getFullYear())}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
}

/** The last `count` days, today last, each with its total (0 where Health Connect has none). */
export function lastDays(days: PhoneStepDays, now: Date, count: number): [string, number][] {
  const totals = new Map(days);
  const out: [string, number][] = [];
  for (let back = count - 1; back >= 0; back--) {
    const day = phoneDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - back, 12));
    out.push([day, totals.get(day) ?? 0]);
  }
  return out;
}

/** An iPhone has counted its steps all along, and Apple never says whether KWAZO may read them: none at all is Steps left
 *  off in Apple's box (41f-ii). */
export const noStepsFound = (view: StepsView, iPhone: boolean): boolean => iPhone && view.phase === "on" && view.days !== null && view.days.length === 0;

/** Today's steps for the Dashboard (43h): the number, or why there is none. `ask`: something the person can put right. */
export type StepsToday =
  | { kind: "loading" }
  | { kind: "failed" }
  | { kind: "none" }
  | { kind: "count"; steps: number }
  | { kind: "ask"; why: "off" | "update" | "blocked" | "notFound" };

/** Never a 0 for steps nobody read: not set up, not allowed, or not read yet today. */
export function stepsToday(view: StepsView, now: Date, iPhone: boolean): StepsToday {
  if (view.phase === "loading" || view.phase === "none") return { kind: view.phase };
  if (view.phase !== "on") return { kind: "ask", why: view.phase };
  if (view.days === null) return { kind: view.failed ? "failed" : "loading" };
  if (noStepsFound(view, iPhone)) return { kind: "ask", why: "notFound" };
  const today = phoneDay(now);
  if (view.readOn !== today && !view.days.some(([day]) => day === today)) return { kind: view.failed ? "failed" : "loading" };
  return { kind: "count", steps: lastDays(view.days, now, 1)[0]?.[1] ?? 0 };
}

/** The days of the read window whose total differs from the one the server last took. A day Health Connect no longer has
 *  steps for (deleted there) is sent as 0; a day over the most is a fault and never sent. A reading with no steps in any day
 *  is Steps switched off in Apple Health, which answers it with nothing at all, and changes nothing the server has (40f, H4). */
export function changedDays(read: PhoneStepDays, sent: readonly (readonly [string, number])[], now: Date): { day: string; steps: number }[] {
  if (!read.some(([, steps]) => steps > 0)) return [];
  const before = new Map(sent);
  return lastDays(read, now, STEP_DAYS_READ)
    .filter(([day, steps]) => steps <= STEPS_DAY_MOST && (before.get(day) ?? 0) !== steps && (before.has(day) || steps > 0))
    .map(([day, steps]) => ({ day, steps }));
}

export interface Steps {
  /** Reads the person's file and where steps stand, then their steps. */
  start: () => Promise<void>;
  view: () => StepsView;
  subscribe: (listener: () => void) => () => void;
  /** Set up, from the Steps box: Android's one box for runs and steps (`HealthLink.setUp`); then, steps allowed, they are
   *  read and sent. "blocked": set up, with steps left off in Android's box; "refused": nothing allowed. */
  connect: () => Promise<"on" | "blocked" | "refused">;
  /** Allow: Android's box for Steps alone, where the person is set up and steps are not allowed. What came of it. */
  allow: () => Promise<"on" | "refused">;
  /** Reads the steps again (`force`, or at most every READ_AGAIN_MS) and sends the days that changed. */
  read: (force: boolean) => Promise<void>;
  /** KWAZO stops reading Health Connect for this person, runs and steps alike (`HealthLink.disconnect`). Steps already
   *  saved stay in their account. */
  disconnect: () => Promise<void>;
  /** Where steps stand again, as the person comes back from Health Connect or Google Play. */
  recheck: () => Promise<void>;
  stop: () => void;
}

export function createSteps(opts: {
  native: HealthNative | null;
  /** The person's own file on this phone (`steps-<id>.json`). */
  store: TextStore;
  send: StepsSender;
  now?: () => number;
  timeZone: () => string | null;
  /** Whether this person set up Health Connect on this phone: one Set up for runs and steps (`healthLink.ts`). */
  link: HealthLink;
  /** Whether another account has set up Health Connect in this app on this phone (`othersWatchedHere`). */
  othersHere?: () => boolean;
}): Steps {
  const { native, store } = opts;
  const now = opts.now ?? Date.now;
  let file: StepsFile = EMPTY_FILE;
  let view: StepsView = { phase: "loading", days: null, readOn: null, failed: false, othersHere: false };
  const { link } = opts;
  let stopped = false;
  /** This box's own Set up is under way: it reads the steps itself, so the link's word of it is not acted on twice. */
  let connecting = false;
  /** Started: what the person's set up says when this starts is read by `start` itself; only a later change is acted on. */
  let ready = false;
  /** Whether the person left (signed out) while the phone was waiting on Health Connect, the file or the server. */
  const left = () => stopped;
  /** A read under way: a second asked meanwhile reads nothing. */
  let reading = false;
  let lastRead = Number.NEGATIVE_INFINITY;
  const listeners = new Set<() => void>();
  const change = (next: Partial<StepsView>) => {
    if (stopped) return;
    view = { ...view, ...next };
    for (const listener of listeners) listener();
  };
  const write = async () => {
    if (stopped) return;
    try {
      await store.write(JSON.stringify(file));
    } catch {
      // Held in memory: written again with the next send. A day not remembered is only sent again, and kept once.
    }
  };

  const phaseNow = async (): Promise<StepsPhase> => {
    if (native === null) return "none";
    const status = native.stepsStatus();
    if (status === "none") return "none";
    if (status !== "available") return "update";
    // Not read yet: nothing is known of it, and a page that asks early never says "Set up" to somebody set up (40f).
    if (link.view().connected === null) return "loading";
    if (link.view().connected !== true) return "off";
    const granted: unknown = await native.granted().catch((): string[] => []);
    return Array.isArray(granted) && granted.includes(READ_STEPS) ? "on" : "blocked";
  };

  const sendChanged = async (read: PhoneStepDays, readAt: number) => {
    const at = new Date(readAt);
    const changed = changedDays(read, file.sent, at);
    if (changed.length === 0) return;
    const today = phoneDay(at);
    const onlyToday = changed.every((d) => d.day === today);
    if (onlyToday && file.sentAt !== null && readAt - file.sentAt < SEND_AGAIN_MS && readAt >= file.sentAt) return;
    const zone = opts.timeZone();
    if (zone === null) return;
    const answer = await opts.send({ readAt, zone, days: changed }).catch((): StepsSent => ({ kind: "later" }));
    if (answer.kind === "later" || left()) return;
    const cutoff = phoneDay(new Date(readAt - STEP_DAYS_KEEP_DAYS * DAY_MS));
    const kept = new Map(file.sent);
    for (const d of changed) if (answer.taken === undefined || answer.taken.includes(d.day)) kept.set(d.day, d.steps);
    file = { ...file, sent: [...kept].filter(([day]) => day > cutoff).sort(([a], [b]) => a.localeCompare(b)).slice(-STEP_DAYS_KEEP_DAYS), sentAt: readAt };
    await write();
  };

  const read = async (force: boolean): Promise<void> => {
    if (stopped || native === null || reading) return;
    // A reading of yesterday is read again at once, however new.
    if (!force && view.readOn === phoneDay(new Date(now())) && now() - lastRead < READ_AGAIN_MS) return;
    reading = true;
    try {
      const phase = await phaseNow().catch((): StepsPhase => "none");
      if (phase !== view.phase) change({ phase });
      if (phase !== "on" || left()) return;
      const readAt = now();
      let raw: unknown;
      try {
        raw = await native.stepDays(STEP_DAYS_READ);
      } catch {
        change({ failed: true });
        return;
      }
      // Not allowed any more (taken back in Health Connect since the phase was read).
      if (raw === null) {
        change({ phase: await phaseNow().catch((): StepsPhase => "none") });
        return;
      }
      const parsed = phoneStepDaysSchema.safeParse(raw);
      if (!parsed.success) {
        change({ failed: true });
        return;
      }
      if (left()) return;
      lastRead = readAt;
      change({ days: parsed.data, readOn: phoneDay(new Date(readAt)), failed: false });
      await sendChanged(parsed.data, readAt);
    } finally {
      reading = false;
    }
  };

  // Set up or disconnected from Runs from a watch or Settings: where steps stand now, and, set up, the steps are read.
  const unlink = link.subscribe(() => {
    if (connecting || stopped || !ready) return;
    void (async () => {
      const phase = await phaseNow().catch((): StepsPhase => "none");
      change(phase === "off" ? { phase, days: null, failed: false } : { phase });
      await read(true);
    })();
  });

  return {
    start: async () => {
      try {
        const text = await store.read();
        const kept = text === null ? null : stepsFileSchema.safeParse(JSON.parse(text));
        if (kept?.success === true) file = kept.data;
      } catch {
        // A file that cannot be read: each day in the window is sent again, and the server keeps the newest.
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
      change({ phase: await phaseNow().catch((): StepsPhase => "none"), othersHere });
      await read(true);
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
      const phase = await phaseNow().catch((): StepsPhase => "none");
      change({ phase, failed: false });
      if (answer === "refused" || left()) return "refused";
      if (phase !== "on") return "blocked";
      await read(true);
      return "on";
    },
    allow: async () => {
      // A Disconnect waiting for KWAZO to close: Android would answer with what it is about to take back.
      if (native === null || stopped || link.needsRestart()) return "refused";
      // A copy of the app built before steps has no `askSteps`: nothing is allowed.
      const allowed: unknown = await Promise.resolve()
        .then(() => native.askSteps())
        .catch((): string[] => []);
      await link.askedSteps();
      const phase = await phaseNow().catch((): StepsPhase => "none");
      change({ phase, failed: false });
      if (!Array.isArray(allowed) || !allowed.includes(READ_STEPS) || phase !== "on" || left()) return "refused";
      await read(true);
      return "on";
    },
    read,
    disconnect: async () => {
      if (stopped) return;
      await link.disconnect();
      const phase = await phaseNow().catch((): StepsPhase => "none");
      change(phase === "on" ? { phase } : { phase, days: null, failed: false });
    },
    recheck: async () => {
      change({ phase: await phaseNow().catch((): StepsPhase => "none") });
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

/** Sends as `ownerId` only: asked while somebody else is signed in, nothing goes. A refusal of the days themselves, which
 *  the app cannot fix by sending again (its own fault), is taken as sent, so it is not sent at every read. */
export function stepsSender(session: Session, ownerId: string): StepsSender {
  return async (body) => {
    const state = session.state();
    if (state.kind !== "in" || state.user.id !== ownerId) return { kind: "later" };
    const answer = await session.signedIn({ method: "PUT", path: "/v1/me/step-days", body, waitMs: 30_000 }, anyReply);
    if (answer.kind === "ok") {
      // The server kept none of the days (a time zone it does not know, a clock far ahead): none is settled, so they go
      // again later.
      const reply = stepDaysResponseSchema.safeParse(answer.data);
      if (!reply.success) return { kind: "sent" };
      if (reply.data.kept === 0) return { kind: "later" };
      return reply.data.taken === undefined ? { kind: "sent" } : { kind: "sent", taken: reply.data.taken };
    }
    return answerSays(answer) === "refused" ? { kind: "sent" } : { kind: "later" };
  };
}
