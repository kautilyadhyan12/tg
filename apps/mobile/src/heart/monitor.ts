// The heart rate monitor the person connected (ROADMAP Stage 5 item 37f-i): a chest strap, or a watch
// whose heart rate broadcast is on. Connected once, in Settings or on the Running page, and kept on this
// phone for this person (a file naming them, so it goes with their account). A run reads it; a workout
// (item 64) will read the same.
//
// THE WORST THING HERE: a heart rate that is not the person's shown as theirs, so they push harder than is
// safe. So a reading counts only from the one monitor the app was told to watch, by its Bluetooth address (on an
// iPhone, the name the iPhone gives it: 41e), never another strap near by with the same name; a reading the strap says has no skin under it, or that
// no heart beats, is no reading (`heartReadingOf`); and a reading older than HEART_FRESH_MS is never shown
// as now: the screen says No signal.
import { useEffect, useReducer, useState, useSyncExternalStore } from "react";
import { AppState, PermissionsAndroid, Platform } from "react-native";
import { File, Paths } from "expo-file-system";
import {
  addressChanges,
  bluetoothAskSchema,
  heartBondSchema,
  heartReadingOf,
  keptHeartMonitorSchema,
  pairOutcome,
  phoneBondedSchema,
  phoneHeartSamplesSchema,
  phoneHeartStatusSchema,
  type HeartBond,
  type HeartFound,
} from "@app/shared";
import { heartNative, type HeartNative } from "./heartNative";

/** A reading older than this is not the heart rate now. Straps send one a second. */
export const HEART_FRESH_MS = 5000;
/** At most this many readings wait for the run to take them (hours of one a second). */
const PENDING_MOST = 20_000;

export interface Monitor {
  /** Its Bluetooth address. */
  id: string;
  /** What it calls itself ("Polar H10 9EF6E824"); "" when it says nothing. */
  name: string;
}
export interface Reading {
  /** The phone's clock, ms since 1970. */
  at: number;
  bpm: number;
}

/** Where the monitor is kept: a file, or a test's stand-in. */
export interface HeartFiles {
  read: (name: string) => Promise<string | null>;
  write: (name: string, text: string) => Promise<void>;
  remove: (name: string) => void;
}
const phoneFiles: HeartFiles = {
  read: async (name) => {
    const file = new File(Paths.document, name);
    return file.exists ? await file.text() : null;
  },
  write: (name, text) => {
    const file = new File(Paths.document, name);
    if (!file.exists) file.create();
    file.write(text);
    return Promise.resolve();
  },
  remove: (name) => {
    const file = new File(Paths.document, name);
    if (file.exists) file.delete();
  },
};
const fileFor = (userId: string) => `heart-monitor-${userId}.json`;

let native: HeartNative | null = heartNative;
let files: HeartFiles = phoneFiles;
let person: string | null = null;
let saved: Monitor | null = null;
/** What the Bluetooth code was told to watch; null for nothing. */
let watching: string | null = null;
/** When the Bluetooth code last refused to watch it (Nearby devices not allowed then), on the phone's clock; null
 *  when it took it. It is asked again, at most each WATCH_AGAIN_MS, once allowed (37n, the bug hunt's C2). */
let refusedAt: number | null = null;
/** A watch the Bluetooth code refused is asked again this often. */
const WATCH_AGAIN_MS = 3000;
/** A monitor picked in the box and not yet saved: watched in place of the saved one while it is tried. */
let trying: string | null = null;
let holds = 0;
/** Bumped by resetHeart: a hold taken before it is not let go after it. */
let generation = 0;
let latest: (Reading & { device: string }) | null = null;
let pending: Reading[] = [];
/** Each workout's own queue of the saved monitor's readings (64a-vi), beside the run's `pending`: a run and a workout
 *  on at the same time each get every reading, never only the ones the other left. */
const queues = new Set<Reading[]>();
let changes = 0;
const listeners = new Set<() => void>();

const same = (a: string | null, b: string | null): boolean => a !== null && b !== null && a.toUpperCase() === b.toUpperCase();
const tell = () => {
  changes += 1;
  for (const l of listeners) l();
};

export function subscribeHeart(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export const heartChanges = (): number => changes;
export const monitorNow = (): Monitor | null => saved;

/** Tests hand in their own Bluetooth and files, and start from nothing. */
export function resetHeart(withNative: HeartNative | null = heartNative, withFiles: HeartFiles = phoneFiles): void {
  native = withNative;
  files = withFiles;
  person = null;
  saved = null;
  watching = null;
  refusedAt = null;
  trying = null;
  holds = 0;
  generation += 1;
  latest = null;
  pending = [];
  queues.clear();
  tell();
}

function rewatch(): void {
  const target = trying ?? (holds > 0 ? (saved?.id ?? null) : null);
  if (same(target, watching) || (target === null && watching === null)) return;
  watching = target;
  latest = null;
  refusedAt = null;
  if (native === null) return;
  if (target === null) native.unwatch();
  else if (!native.watch(target)) refusedAt = Date.now();
}

/** A watch refused (Nearby devices not allowed at the time, perhaps taken back mid-run) asked again once it is
 *  allowed: the monitor watched, and only ever the one being watched, never another (37n, C2). */
function watchAgain(): void {
  if (native === null || watching === null || refusedAt === null) return;
  const now = Date.now();
  if (Math.abs(now - refusedAt) < WATCH_AGAIN_MS) return;
  refusedAt = native.allowed() && native.watch(watching) ? null : now;
}

/** This person's monitor, read once they are signed in. Anything unreadable is no monitor. */
export async function loadMonitor(userId: string): Promise<void> {
  if (person === userId) return;
  person = userId;
  saved = null;
  try {
    const text = await files.read(fileFor(userId));
    const kept = text === null ? null : keptHeartMonitorSchema.safeParse(JSON.parse(text));
    if (person === userId && kept?.success === true) saved = kept.data;
  } catch {
    // No monitor.
  }
  rewatch();
  tell();
}

export async function saveMonitor(monitor: Monitor): Promise<void> {
  if (person === null) return;
  saved = { id: monitor.id, name: monitor.name.slice(0, 100) };
  trying = null;
  await files.write(fileFor(person), JSON.stringify(saved));
  rewatch();
  tell();
}

export function forgetMonitor(): void {
  if (person !== null) files.remove(fileFor(person));
  saved = null;
  pending = [];
  for (const q of queues) q.length = 0;
  rewatch();
  tell();
}

/** Keep the saved monitor connected while something shows or records its heart rate. */
export function holdHeart(): () => void {
  holds += 1;
  rewatch();
  const mine = generation;
  let released = false;
  return () => {
    if (released || mine !== generation) return;
    released = true;
    holds -= 1;
    rewatch();
  };
}

/** Watch a monitor picked in the box, in place of the saved one, until `endTry`. */
export function tryMonitor(id: string): void {
  trying = id;
  rewatch();
  tell();
}
export function endTry(): void {
  trying = null;
  rewatch();
  tell();
}
export const tryingNow = (): string | null => trying;

/** Takes what the Bluetooth code has kept since the last look. Only the watched monitor's readings
 *  count; the saved one's wait for the run (`takeHeartReadings`), a monitor being tried keeps none. */
export function pullHeart(): void {
  if (native === null) return;
  watchAgain();
  const parsed = phoneHeartSamplesSchema.safeParse(native.take());
  if (!parsed.success) return;
  let moved = false;
  for (const sample of parsed.data) {
    if (!same(sample.device, watching)) continue;
    const reading = heartReadingOf(sample.bytes);
    if (reading === null) continue;
    // Readings come in the order the monitor sent them: the newest to come is the heart rate now, even
    // where the phone's clock was moved back since the one before.
    latest = { device: sample.device, at: sample.at, bpm: reading.bpm };
    moved = true;
    if (trying === null && same(sample.device, saved?.id ?? null)) {
      pending.push({ at: sample.at, bpm: reading.bpm });
      if (pending.length > PENDING_MOST) pending = pending.slice(-PENDING_MOST);
      for (const q of queues) {
        q.push({ at: sample.at, bpm: reading.bpm });
        if (q.length > PENDING_MOST) q.splice(0, q.length - PENDING_MOST);
      }
    }
  }
  if (moved) tell();
}

/** The saved monitor's readings since the run last took them. */
export function takeHeartReadings(): Reading[] {
  pullHeart();
  const out = pending;
  pending = [];
  return out;
}

/** A queue of its own of the saved monitor's readings, for a workout (64a-vi): `take` hands over those since its last
 *  take, as `takeHeartReadings` does for the run; a monitor being tried, another monitor, or a reading with no heart
 *  beating behind it never reaches it. `close` stops it. A person who signs out takes theirs away (`resetHeart`,
 *  `forgetMonitor` empty it). */
export function heartQueue(): { take: () => Reading[]; close: () => void } {
  const q: Reading[] = [];
  queues.add(q);
  return {
    take: () => {
      pullHeart();
      return q.splice(0, q.length);
    },
    close: () => {
      queues.delete(q);
      q.length = 0;
    },
  };
}

/** The heart rate now from the watched monitor, or null: none yet, another monitor's, or older than
 *  HEART_FRESH_MS. */
export function heartNow(now: number): number | null {
  if (latest === null || !same(latest.device, watching)) return null;
  if (now - latest.at > HEART_FRESH_MS || latest.at - now > HEART_FRESH_MS) return null;
  return latest.bpm;
}

/** The heart rate now from the person's SAVED monitor, for the run's voice (37f-ii-b): null while another
 *  is tried in the box, when the saved one is not the one watched, or as heartNow. */
export function savedHeartNow(now: number): number | null {
  pullHeart();
  if (trying !== null || !same(watching, saved?.id ?? null)) return null;
  return heartNow(now);
}

// ── Pairing a monitor whose address changes (37f-ii-b) ──────────────────────────────────────────────

/** How long Android's pairing box waits for the person before the monitor is kept unpaired. */
export const PAIR_WAIT_MS = 60_000;
/** The paired list is read again this often while pairing: Android's own message may name another address. */
const PAIR_LOOK_MS = 1000;
export type Paired = { kind: "paired"; id: string } | { kind: "notPaired" } | { kind: "notNeeded" };

/** The addresses of the devices paired with this phone. */
export function bondedNow(): string[] {
  if (native === null) return [];
  const parsed = phoneBondedSchema.safeParse(native.bonded());
  return parsed.success ? parsed.data : [];
}
export const isPaired = (id: string): boolean => bondedNow().some((a) => same(a, id));

/** Whether Save pairs this monitor first: its address changes, and it is not paired at it already. */
export const needsPairing = (found: HeartFound): boolean => native !== null && addressChanges(found.id, found.type) && !isPaired(found.id);

/** Pairs a monitor whose address changes, so Android finds it whatever address it shows: the lasting
 *  address to keep, once Android says the one picked is paired (`pairOutcome`). One with a fixed address,
 *  or already paired at the address picked, needs none. Cancel, a refusal, or no answer in PAIR_WAIT_MS is
 *  not paired: it is kept at the address picked. Android's messages are read as they come, and the one picked
 *  is also asked each PAIR_LOOK_MS, so Cancel is seen at once where a message is lost (round one, H1). */
export function pairMonitor(found: HeartFound, waitMs: number = PAIR_WAIT_MS): Promise<Paired> {
  const bt = native;
  if (bt === null || !needsPairing(found)) return Promise.resolve({ kind: "notNeeded" });
  const before = bondedNow();
  return new Promise((resolve) => {
    const bonds: HeartBond[] = [];
    let done = false;
    let listening: { remove: () => void } | null = null;
    let late: ReturnType<typeof setTimeout> | null = null;
    let looking: ReturnType<typeof setInterval> | null = null;
    const finish = (out: Paired) => {
      if (done) return;
      done = true;
      listening?.remove();
      if (late !== null) clearTimeout(late);
      if (looking !== null) clearInterval(looking);
      resolve(out);
    };
    const look = () => {
      const asked = bt.bondState(found.id);
      const after = bondedNow();
      const mineLast = [...bonds].reverse().find((b) => same(b.device, found.id))?.state;
      const began = bonds.some((b) => same(b.device, found.id) && b.state === "bonding");
      // "none" counts only after it was pairing: before Android begins, the one picked reads "none" too. "bonded"
      // counts once the paired list has changed: read a moment before the list catches up, it would find nothing
      // new and end not paired (round one's re-check, L5); the next look sees both.
      const listChanged = after.some((a) => !before.some((b) => same(a, b)));
      const counts = asked === "bonding" || (asked === "bonded" && listChanged) || (asked === "none" && began);
      if (counts && asked !== mineLast) bonds.push({ device: found.id, state: asked });
      const out = pairOutcome(found.id, before, after, bonds);
      if (out.kind !== "waiting") finish(out);
    };
    listening = bt.addListener("bond", (raw) => {
      const bond = heartBondSchema.safeParse(raw);
      if (!bond.success) return;
      bonds.push(bond.data);
      look();
    });
    looking = setInterval(look, PAIR_LOOK_MS);
    late = setTimeout(() => {
      // One last look: paired in the last moment is paired.
      look();
      finish({ kind: "notPaired" });
    }, waitMs);
    const answer = bt.pair(found.id);
    // Android says it is paired already: it finds it, as it does any device it has paired (round one, L1).
    if (answer === "already") finish({ kind: "paired", id: found.id });
    else if (answer !== "started") finish({ kind: "notPaired" });
  });
}

/** "location": Android 11 and older with Location off, which hear no monitor (37n, the bug hunt's C5). */
export type BluetoothState = "none" | "denied" | "off" | "location" | "on";
export function bluetoothState(): BluetoothState {
  if (native === null) return "none";
  const radio = native.radio();
  if (radio === "none") return "none";
  if (!native.allowed()) return "denied";
  if (radio !== "on") return "off";
  // A copy of the app built before 37n has no such question: as before, on.
  return native.locationOff?.() === true ? "location" : "on";
}

/** As `bluetoothState`, for the monitor watched: Location off is the reason for no heart rate only while the phone is
 *  listening for it (not paired, not heard since the app started). A monitor Android already knows connects with
 *  Location off (round one, H1). */
export function monitorBluetoothState(): BluetoothState {
  const state = bluetoothState();
  if (state !== "location" || native === null) return state;
  const status = phoneHeartStatusSchema.safeParse(native.status());
  return status.success && status.data.finding ? "location" : "on";
}

/** What the person allows for a monitor, by the name their phone gives it in its settings: Android's "Nearby devices",
 *  an iPhone's "Bluetooth" (41e). */
export const allowName = (): string => (Platform.OS === "ios" ? "Bluetooth" : "Nearby devices");

/** Whether pressing Allow can still show the phone's own question. An iPhone asks once: after Don't Allow only its
 *  Settings can (41e). Android says so only when asked again (`askNearby`'s "blocked"). */
export function bluetoothAskable(): boolean {
  if (Platform.OS !== "ios") return true;
  return native?.canAsk?.() === true;
}

/** On an iPhone (41e, round one's L2): the monitor saved is one this iPhone has never connected to, so it is never found
 *  here. An iPhone's name for a monitor is that iPhone's alone, and the file naming it comes over to a new iPhone in a
 *  backup. The iPhone's code listens for such a one (`finding`); a monitor it knows it connects straight away. */
export function monitorUnknownHere(): boolean {
  if (Platform.OS !== "ios" || native === null) return false;
  const status = phoneHeartStatusSchema.safeParse(native.status());
  return status.success && status.data.finding;
}

/** Android's "Nearby devices" (12 and later), or the location older Androids need to find a monitor; an iPhone's own
 *  Bluetooth box (41e). "blocked": the person said Don't allow before, so only the app's settings can change it. */
export async function askNearby(): Promise<"granted" | "denied" | "blocked"> {
  if (Platform.OS === "ios") return bluetoothAskSchema.parse(await native?.ask?.());
  if (Platform.OS !== "android") return "denied";
  const needs =
    typeof Platform.Version === "number" && Platform.Version >= 31
      ? [PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN, PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT]
      : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];
  const answers = await PermissionsAndroid.requestMultiple(needs);
  const said = needs.map((p) => answers[p]);
  if (said.every((a) => a === PermissionsAndroid.RESULTS.GRANTED)) return "granted";
  return said.some((a) => a === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) ? "blocked" : "denied";
}

export const askBluetoothOn = (): void => {
  native?.askRadio();
};

export function useMonitor(): Monitor | null {
  return useSyncExternalStore(subscribeHeart, monitorNow);
}

/** Whether the app is on screen: anything but known to be in the background. */
function useAppInFront(): boolean {
  const [inFront, setInFront] = useState(AppState.currentState !== "background");
  useEffect(() => {
    const heard = AppState.addEventListener("change", (next) => {
      setInFront(next !== "background");
    });
    return () => {
      heard.remove();
    };
  }, []);
  return inFront;
}

/** While `active` and the app is on screen: the saved monitor kept connected, read each second; the heart rate now, or
 *  null. In the background a page's hold is let go, so a page nobody looks at never calls the monitor (37v round one,
 *  H1: a monitor given up on is tried each minute while watched); a run's and a workout's own holds are their recorder's
 *  (`holdHeart`), kept with the screen off. */
export function useHeartNow(active: boolean): { monitor: Monitor | null; bpm: number | null; bluetooth: BluetoothState } {
  const monitor = useMonitor();
  const inFront = useAppInFront();
  useSyncExternalStore(subscribeHeart, heartChanges);
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!active || !inFront || monitor === null) return;
    const release = holdHeart();
    const every = setInterval(() => {
      pullHeart();
      tick();
    }, 1000);
    return () => {
      clearInterval(every);
      release();
    };
  }, [active, inFront, monitor]);
  return { monitor, bpm: monitor === null ? null : heartNow(Date.now()), bluetooth: monitorBluetoothState() };
}
