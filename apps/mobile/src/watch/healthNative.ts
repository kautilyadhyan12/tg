// Runs from a watch, steps and weight (ROADMAP Stage 5 items 40a, 40b and 40c), through Health Connect: this app's Android code in
// `modules/health-connect`. On an iPhone, Apple Health's (41f-i and 41f-ii; `appleHealthNative.ts`), handed to the same code
// in the same shapes. The tests hand in their own; a phone without either is a phone with nothing to connect.
import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";
import { appleHealthNative, type AppleNative } from "./appleHealthNative";

export interface HealthNative {
  /** "available"; "update" (Health Connect to install or update); "none" (this phone cannot). */
  status(): string;
  /** This app's own package name. */
  ownApp(): string;
  /** The permissions allowed, of those the app asks for. */
  granted(): Promise<string[]>;
  /** The permissions the phone's own box has never asked this app about: an iPhone's, where Apple says so (41f-ii);
   *  Android cannot tell, and has none. */
  unasked?: () => Promise<string[]>;
  /** Health Connect's own box for runs alone (Allow, where runs were left off); the permissions allowed when it closes. */
  ask(): Promise<string[]>;
  /** Set up (40b): Android's own box, once, for everything KWAZO reads (runs, and steps on Android 14 and later), a
   *  switch each; the permissions allowed when it closes. */
  askAll(): Promise<string[]>;
  /** The sessions that began between two times (epoch ms), read through phoneAppSessionsSchema. */
  sessions(fromMs: number, toMs: number): Promise<unknown>;
  /** One session whole, read through phoneAppRunSchema; null where it is gone. */
  session(id: string): Promise<unknown>;
  /** Android's own box asking to share one session's route (40a-ii), read through phoneRouteSchema; null where the
   *  person did not allow it. */
  askRoute(id: string): Promise<unknown>;
  /** Takes back every permission the person gave the app. */
  disconnect(): Promise<boolean>;
  /** Whether a Disconnect is waiting for the app to close (Android 14 and later take the permissions back only then):
   *  until it closes, Set up would be undone. */
  disconnectPending(): boolean;
  /** Health Connect's own page for this app. */
  openSettings(): boolean;
  /** Google Play's page for Health Connect. */
  openStore(): boolean;
  /** Where Health Connect's "Read privacy policy" link goes. */
  setPrivacyUrl(url: string): boolean;
  /** Whether this phone can count steps (40b): "available" on Android 14 and later with Health Connect, and on an iPhone
   *  with Apple Health; "update" where Health Connect is to be updated; "none" otherwise. */
  stepsStatus(): string;
  /** Android's own box asking for Steps alone (40b: Allow, where steps were left off); the permissions allowed when it
   *  closes. */
  askSteps(): Promise<string[]>;
  /** The last `days` days' totals, read through phoneStepDaysSchema; null where steps may not be read. */
  stepDays(days: number): Promise<unknown>;
  /** Android's own box asking for Weight alone (40c: Allow on Body, where weight was left off or never asked); the
   *  permissions allowed when it closes. */
  askWeight(): Promise<string[]>;
  /** The weighings saved between two times (epoch ms), read through phoneWeighInsSchema; null where weight may not be
   *  read. */
  weighIns(fromMs: number, toMs: number): Promise<unknown>;
}

export const healthNative: HealthNative | null =
  Platform.OS === "ios" ? appleHealthNative(requireOptionalNativeModule<AppleNative>("AppleHealth")) : requireOptionalNativeModule<HealthNative>("HealthConnect");
