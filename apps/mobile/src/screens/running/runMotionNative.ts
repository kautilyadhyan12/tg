// The phone's motion during a run (ROADMAP Stage 5 item 37i): this app's own code in `modules/run-motion`, Android's and,
// since 41c, the iPhone's, which hands over the same things. The tests hand in their own (test/screens/setup.js); a phone
// without it (a copy built before it) records a run exactly as before, with no motion.
import { requireOptionalNativeModule } from "expo";

export interface RunMotionNative {
  /** Start reading the accelerometer, 25 times a second: false on a phone with none. Twice is one listener. */
  start(): boolean;
  /** Stop reading it, and forget what was not taken. */
  stop(): void;
  /** The seconds finished since the last take (read through phoneMotionSchema). */
  take(): unknown;
  /** The compass for the map's beam (37p): false on a phone with none. A copy built before 37p has none of these. */
  compassStart?(): boolean;
  compassStop?(): void;
  /** Where the person is, for the gap between magnetic and true north there. */
  compassPlace?(lat: number, lng: number): void;
  /** "heading": each reading while the compass reads (read through phoneCompassSchema, worked out in compassHeading.ts). */
  addListener?(event: "heading", listener: (said: unknown) => void): { remove: () => void };
  /** The phone's own step counter for an indoor run (37q-ii-a); a copy built before 37q-ii-a has none of these. Whether
   *  the phone has one at all. */
  stepsCan?(): boolean;
  /** An iPhone's alone (41c): asks for Motion & Fitness, the first time with the iPhone's own question. "ok"; "settings"
   *  where the person said no or may not change it, so only Settings turns it on; "none" on a phone that counts no steps.
   *  Android asks for Physical activity in the app's own code (RunLayer's askActivity). */
  stepsAsk?(): Promise<string>;
  /** Start reading it: "ok", "denied" (Physical activity or Motion & Fitness not allowed) or "none" (no counter). Twice
   *  is one listener. */
  stepsStart?(): string;
  stepsStop?(): void;
  /** The readings since the last take (read through phoneStepsSchema, turned into steps since Start in indoorSteps.ts). */
  stepsTake?(): unknown;
  /** An iPhone's alone (41d): whether the readings are up to now. False from the moment the app slept (the screen locked,
   *  or the app closed) until the steps the iPhone counted meanwhile are in the next take: the app decides nothing from a
   *  gap that is only its own sleep. Android's counter goes on with the screen off through the run's service, and has none. */
  stepsSettled?(): boolean;
}

export const runMotionNative: RunMotionNative | null = requireOptionalNativeModule<RunMotionNative>("RunMotion");
