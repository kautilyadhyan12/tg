// One Set up for Google Health Connect (ROADMAP Stage 5 item 40b; Kd, 2026-12-04, `rulings/2026-12-03-40b.md`): Android's
// own box asks once for everything KWAZO reads (runs, steps where the phone counts them, and weight since 40c), a switch
// each, and runs, steps and weight all read whether THIS person set it up. Android takes back every one of the app's Health Connect permissions at
// once (and only when the app's process ends), so Disconnect stops them all, wherever it is pressed.
//
// Set up is the person's, never the phone's: Android lets the APP read Health Connect. Each person's own file on the
// phone says they set it up (`health-connect-<id>.json`); somebody else who signs in on the same phone reads nothing of
// it until they set it up themselves.
import { healthConnectFileSchema, type HealthConnectFile } from "@app/shared";
import type { TextStore } from "../screens/food/outbox";
import type { HealthNative } from "./healthNative";

export interface HealthLinkView {
  /** Whether this person set up Health Connect on this phone; null until their file is read. */
  connected: boolean | null;
  /** False where they set up runs before one Set up covered steps (40a) and were never asked about Steps since. */
  stepsAsked: boolean;
  /** False where they set up before Set up covered weight (40c) and were never asked about Weight since: Body asks them. */
  weightAsked: boolean;
}

export interface HealthLink {
  /** Whose set up this is: runs and steps are read only with the link of the person signed in. */
  userId: string;
  /** Reads the person's file; the same wait for every caller. */
  start: () => Promise<void>;
  view: () => HealthLinkView;
  /** Told each time the person sets it up or disconnects, wherever they pressed it. */
  subscribe: (listener: () => void) => () => void;
  /** Android's own box, once, for everything KWAZO reads. Set up where Android allowed any of it ("on"); "refused" where
   *  it allowed none. */
  setUp: () => Promise<"on" | "refused">;
  /** Takes back every permission the person gave the app, and they are no longer set up. */
  disconnect: () => Promise<void>;
  /** The person has now been asked about Steps (Allow, in the Steps box or Settings). */
  askedSteps: () => Promise<void>;
  /** The person has now been asked about Weight (Allow, on Body). */
  askedWeight: () => Promise<void>;
  /** Whether a Disconnect on this phone is waiting for KWAZO to close: Android takes the permissions back only then, so a
   *  Set up before it would show no box and be undone. */
  needsRestart: () => boolean;
  stop: () => void;
}

export function createHealthLink(opts: {
  userId: string;
  native: HealthNative | null;
  /** The person's own file on this phone (`health-connect-<id>.json`). */
  store: TextStore;
  /** Whether the person set up runs before one Set up covered runs and steps (40a's runs file says connected): read once,
   *  where their own file is not there yet, so they need not set it up again. */
  before?: () => Promise<boolean>;
}): HealthLink {
  const { native, store } = opts;
  let view: HealthLinkView = { connected: null, stepsAsked: true, weightAsked: true };
  let stopped = false;
  /** Read after a wait: the person may have signed out meanwhile. */
  const left = () => stopped;
  const pending = (): boolean => {
    try {
      return native?.disconnectPending() === true;
    } catch {
      // A copy of the app built before it knew: as before.
      return false;
    }
  };
  let started: Promise<void> | null = null;
  const listeners = new Set<() => void>();
  /** `always`: told even where it was so already: Android's box has just changed what the app may read. */
  const change = (next: HealthLinkView, always = false) => {
    if (stopped || (view.connected === next.connected && view.stepsAsked === next.stepsAsked && view.weightAsked === next.weightAsked && !always)) return;
    view = next;
    for (const listener of listeners) listener();
  };
  /** The person's file as `next` says: a flag only where they are set up, and only as it differs from a file before it. */
  const fileOf = (next: HealthLinkView): HealthConnectFile =>
    next.connected !== true
      ? { version: 1, connected: false }
      : { version: 1, connected: true, ...(next.stepsAsked ? {} : { stepsAsked: false }), ...(next.weightAsked ? { weightAsked: true } : {}) };
  const write = async (file: HealthConnectFile) => {
    if (stopped) return;
    try {
      await store.write(JSON.stringify(file));
    } catch {
      // Held in memory for as long as the app is open; the person sets it up again after, if it never reached the phone.
    }
  };

  const read = async () => {
    let connected = false;
    let stepsAsked = true;
    let weightAsked = true;
    let found = false;
    try {
      const text = await store.read();
      if (text !== null) {
        found = true;
        const kept = healthConnectFileSchema.safeParse(JSON.parse(text));
        connected = kept.success && kept.data.connected;
        stepsAsked = !kept.success || kept.data.stepsAsked !== false;
        // A file written before Set up covered weight says nothing of it: they were never asked.
        weightAsked = !kept.success || !kept.data.connected || kept.data.weightAsked === true;
      }
    } catch {
      // A file that cannot be read is a person not set up on this phone: they press Set up again.
      found = true;
    }
    if (!found && opts.before !== undefined) {
      connected = await opts.before().catch(() => false);
      // Set up for runs only: Android never asked them about Steps, or Weight.
      if (connected) {
        stepsAsked = false;
        weightAsked = false;
        await write(fileOf({ connected: true, stepsAsked, weightAsked }));
      }
    }
    change({ connected, stepsAsked, weightAsked });
  };

  return {
    userId: opts.userId,
    start: () => {
      started ??= read();
      return started;
    },
    view: () => view,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setUp: async () => {
      // Android would answer with what it is about to take back: nothing is kept until KWAZO is opened again.
      if (native === null || stopped || pending()) return "refused";
      // A copy of the app built before one Set up has no `askAll`: nothing is allowed.
      const allowed: unknown = await Promise.resolve()
        .then(() => native.askAll())
        .catch((): string[] => []);
      // Signed out while Android's box was up: nothing is kept for them.
      if (!Array.isArray(allowed) || allowed.length === 0 || left()) return "refused";
      const now: HealthLinkView = { connected: true, stepsAsked: true, weightAsked: true };
      await write(fileOf(now));
      change(now, true);
      return "on";
    },
    disconnect: async () => {
      if (stopped) return;
      if (native !== null) await native.disconnect().catch(() => false);
      const now: HealthLinkView = { connected: false, stepsAsked: true, weightAsked: true };
      await write(fileOf(now));
      change(now);
    },
    askedSteps: async () => {
      if (stopped || view.stepsAsked || view.connected !== true) return;
      const now: HealthLinkView = { ...view, stepsAsked: true };
      await write(fileOf(now));
      change(now);
    },
    askedWeight: async () => {
      if (stopped || view.weightAsked || view.connected !== true) return;
      const now: HealthLinkView = { ...view, weightAsked: true };
      await write(fileOf(now));
      change(now);
    },
    needsRestart: pending,
    stop: () => {
      stopped = true;
      listeners.clear();
    },
  };
}
