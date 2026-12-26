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
import { READ_STEPS } from "./stepsSync";

/** Reading the person's weighings (40c): the one permission weight needs. */
export const READ_WEIGHT = "android.permission.health.READ_WEIGHT";

export interface HealthLinkView {
  /** Whether this person set up Health Connect on this phone; null until their file is read. */
  connected: boolean | null;
  /** False where they set up runs before one Set up covered steps (40a) and were never asked about Steps since. */
  stepsAsked: boolean;
  /** False where they set up before Set up covered weight (40c) and were never asked about Weight since: Body asks them. */
  weightAsked: boolean;
  /** Whether their own last answer about Weight allowed it (round one H1): Android gives Weight to the APP, so once anybody
   *  on this phone allows it, Android allows it for everybody; only this person's own yes lets their weighings in. */
  weightAllowed: boolean;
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
  /** Takes back every permission the person gave the app, and they are no longer set up. False where the phone could not
   *  keep that they are not (its storage full): opened again KWAZO would read as before, so they are set up still. */
  disconnect: () => Promise<boolean>;
  /** The person has now been asked about Steps (Allow, in the Steps box or Settings). */
  askedSteps: () => Promise<void>;
  /** The person has now been asked about Weight (Allow, on Body), and answered `allowed`. */
  askedWeight: (allowed: boolean) => Promise<void>;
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
  let view: HealthLinkView = { connected: null, stepsAsked: true, weightAsked: true, weightAllowed: false };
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
    if (
      stopped ||
      (view.connected === next.connected && view.stepsAsked === next.stepsAsked && view.weightAsked === next.weightAsked && view.weightAllowed === next.weightAllowed && !always)
    ) {
      return;
    }
    view = next;
    for (const listener of listeners) listener();
  };
  /** The person's file as `next` says: a flag only where they are set up, and only as it differs from a file before it. */
  const fileOf = (next: HealthLinkView): HealthConnectFile =>
    next.connected !== true
      ? { version: 1, connected: false }
      : {
          version: 1,
          connected: true,
          ...(next.stepsAsked ? {} : { stepsAsked: false }),
          ...(next.weightAsked ? { weightAsked: true } : {}),
          ...(next.weightAllowed ? { weightAllowed: true } : {}),
        };
  const write = async (file: HealthConnectFile): Promise<boolean> => {
    if (stopped) return false;
    try {
      await store.write(JSON.stringify(file));
      return true;
    } catch {
      // Held in memory for as long as the app is open; the person sets it up again after, if it never reached the phone.
      return false;
    }
  };
  /** Keeps on the phone that the person is not set up: written, or, where the phone has no room to write, their file taken
   *  away (which makes room) and written again; with no file they are not set up either, unless runs set up before one Set
   *  up say so (40f, L10). */
  const keepOff = async (file: HealthConnectFile): Promise<boolean> => {
    if (await write(file)) return true;
    try {
      await store.write("");
    } catch {
      return false;
    }
    if (await write(file)) return true;
    return opts.before === undefined || !(await opts.before().catch(() => false));
  };

  const read = async () => {
    let connected = false;
    let stepsAsked = true;
    let weightAsked = true;
    let weightAllowed = false;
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
        weightAllowed = kept.success && kept.data.connected && kept.data.weightAllowed === true;
      }
    } catch {
      // A file that cannot be read is a person not set up on this phone: they press Set up again.
      found = true;
    }
    // An iPhone says which kinds Apple's box never asked about (set up before steps and weight came to the iPhone, or
    // Apple's answers gone with a new iPhone): each is asked in its own place with Allow, never said to be not allowed
    // (41f-ii's round one, L1), and nobody's yes stands where Apple holds no answer. Apple failing to say changes nothing.
    if (connected && native?.unasked !== undefined) {
      const never: unknown = await native.unasked().catch((): string[] => []);
      if (Array.isArray(never) && never.includes(READ_STEPS)) stepsAsked = false;
      if (Array.isArray(never) && never.includes(READ_WEIGHT)) {
        weightAsked = false;
        weightAllowed = false;
      }
    }
    if (!found && opts.before !== undefined) {
      connected = await opts.before().catch(() => false);
      // Set up for runs only: Android never asked them about Steps, or Weight.
      if (connected) {
        stepsAsked = false;
        weightAsked = false;
        await write(fileOf({ connected: true, stepsAsked, weightAsked, weightAllowed }));
      }
    }
    change({ connected, stepsAsked, weightAsked, weightAllowed });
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
      // Their own answer about Weight, never the phone's: Android may allow the app through somebody else's yes.
      const now: HealthLinkView = { connected: true, stepsAsked: true, weightAsked: true, weightAllowed: allowed.includes(READ_WEIGHT) };
      await write(fileOf(now));
      change(now, true);
      return "on";
    },
    disconnect: async () => {
      if (stopped) return false;
      const tookBack = native !== null && (await native.disconnect().catch(() => false));
      // Android takes the permissions themselves back, whatever is kept here; an iPhone never does (`unasked` is its alone).
      const cannotRead = tookBack && native.unasked === undefined;
      const now: HealthLinkView = { connected: false, stepsAsked: true, weightAsked: true, weightAllowed: false };
      if (!(await keepOff(fileOf(now))) && !cannotRead) return false;
      change(now);
      return true;
    },
    askedSteps: async () => {
      if (stopped || view.stepsAsked || view.connected !== true) return;
      const now: HealthLinkView = { ...view, stepsAsked: true };
      await write(fileOf(now));
      change(now);
    },
    askedWeight: async (allowed) => {
      if (stopped || view.connected !== true || (view.weightAsked && view.weightAllowed === allowed)) return;
      const now: HealthLinkView = { ...view, weightAsked: true, weightAllowed: allowed };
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
