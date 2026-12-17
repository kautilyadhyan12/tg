// The heart rate monitor's Bluetooth (ROADMAP Stage 5 item 37f-i): this app's own code in `modules/heart-rate`, Android's
// and, since 41e, an iPhone's, under the same names. The tests hand in their own (test/screens/setup.js); a phone without
// it is a phone with no monitor to connect.
import { requireOptionalNativeModule } from "expo";

export interface HeartNative {
  /** "on", "off" (Bluetooth switched off) or "none" (no Bluetooth Low Energy). */
  radio(): string;
  /** Whether Android's "Nearby devices", or an iPhone's Bluetooth for KWAZO, is allowed. */
  allowed(): boolean;
  /** An iPhone's alone (41e): whether Apple's Bluetooth box can still be shown, the person not having answered it. */
  canAsk?(): boolean;
  /** An iPhone's alone (41e): Apple's Bluetooth box, where it can still be shown. "granted"; "blocked" where only Settings
   *  can allow it now. Read through bluetoothAskSchema. */
  ask?(): Promise<unknown>;
  /** True on Android 11 and older with Location off, where no monitor is heard (37n). A copy built before has none. */
  locationOff?(): boolean;
  /** Look for heart rate monitors for 30 s; each heard is sent as "found". False when it cannot. */
  scan(): boolean;
  stopScan(): void;
  /** Connect to this monitor by its Bluetooth address (on an iPhone, the name the iPhone gives it), and again whenever it
   *  comes back in reach or Bluetooth comes on again. False when it may not (Nearby devices not allowed): the app asks again later. */
  watch(address: string): boolean;
  unwatch(): void;
  /** The readings since the last take (read through phoneHeartSamplesSchema). */
  take(): unknown;
  /** The monitor watched, whether it is connected, and whether the phone is listening for it (phoneHeartStatusSchema). */
  status(): unknown;
  /** Android's own "Turn on Bluetooth?" box; an iPhone's "Turn On Bluetooth" box, with its way to Settings. */
  askRadio(): boolean;
  /** The addresses of the devices paired with this phone (read through phoneBondedSchema); none on an iPhone, where a
   *  monitor that wants pairing makes the iPhone ask the person. */
  bonded(): unknown;
  /** Pair with this monitor (37f-ii-b): "started" (Android asks the person), "already", "failed". */
  pair(address: string): string;
  /** Whether Android has this monitor paired now: "bonded", "bonding", "none" or "unknown". */
  bondState(address: string): string;
  /** "found": a monitor heard while looking (heartFoundSchema); "bond": a device paired or not (heartBondSchema). */
  addListener(event: "found" | "bond", listener: (said: unknown) => void): { remove: () => void };
}

export const heartNative: HeartNative | null = requireOptionalNativeModule<HeartNative>("HeartRate");
