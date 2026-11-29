// An indoor run kept going with the screen locked (ROADMAP Stage 5 item 37q-ii-b): this app's Android code in
// `modules/run-service`, the run's service with its notification and a beat once a second. There is none on an iPhone yet
// (Stage 5 item 21), on a copy built before it, nor in the tests, which hand in their own (test/screens/setup.js); a phone
// without it records an indoor run as before, its steps looked at while the app is in front.
import { requireOptionalNativeModule } from "expo";

export interface RunServiceNative {
  /** The run's service started with its notification (`title`, `body`, in `colour`), and the beat begun: false when Android
   *  refused the start (the app not in front). Twice is one service and one beat. */
  start(title: string, body: string, colour: string): boolean;
  /** The service stopped, its notification gone, and the beat ended. */
  stop(): void;
  /** "beat": once a second while the service is wanted, the screen off included. */
  addListener(event: "beat", listener: () => void): { remove: () => void };
}

export const runServiceNative: RunServiceNative | null = requireOptionalNativeModule<RunServiceNative>("RunService");
