// Runs from a watch through Health Connect (ROADMAP Stage 5 item 40a): this app's Android code in
// `modules/health-connect`. There is none on an iPhone (Apple Health comes with the iPhone version), nor in the tests,
// which hand in their own; a phone without it is a phone with nothing to connect.
import { requireOptionalNativeModule } from "expo";

export interface HealthNative {
  /** "available"; "update" (Health Connect to install or update); "none" (this phone cannot). */
  status(): string;
  /** This app's own package name. */
  ownApp(): string;
  /** The permissions allowed, of those the app asks for. */
  granted(): Promise<string[]>;
  /** Health Connect's own box; the permissions allowed when it closes. */
  ask(): Promise<string[]>;
  /** The sessions that began between two times (epoch ms), read through phoneAppSessionsSchema. */
  sessions(fromMs: number, toMs: number): Promise<unknown>;
  /** One session whole, read through phoneAppRunSchema; null where it is gone. */
  session(id: string): Promise<unknown>;
  /** Android's own box asking to share one session's route (40a-ii), read through phoneRouteSchema; null where the
   *  person did not allow it. */
  askRoute(id: string): Promise<unknown>;
  /** Takes back every permission the person gave the app. */
  disconnect(): Promise<boolean>;
  /** Health Connect's own page for this app. */
  openSettings(): boolean;
  /** Google Play's page for Health Connect. */
  openStore(): boolean;
  /** Where Health Connect's "Read privacy policy" link goes. */
  setPrivacyUrl(url: string): boolean;
}

export const healthNative: HealthNative | null = requireOptionalNativeModule<HealthNative>("HealthConnect");
