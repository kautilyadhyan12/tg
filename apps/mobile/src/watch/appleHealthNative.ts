// Apple Health on an iPhone (ROADMAP Stage 5 item 41f-i), as the one `HealthNative` the app's own code reads (watchSync,
// workoutSync, healthLink): the iPhone's own code (`modules/apple-health`) hands over Apple's workouts, read here through
// their schemas and turned into the very sessions Android's Health Connect hands over (`appleSessionOf`, `appleRunOf` in
// packages/shared/src/appleHealth.ts), so both phones decide alike which are runs and gym workouts, and what is sent.
//
// Two things an iPhone does otherwise, and how the app stands on them:
// - Apple never tells an app what the person allowed it to read; a kind left off reads as no workouts at all. So what is
//   "granted" here is what Apple's box has been answered for, by the app's own name for it (READ_EXERCISE, Android's
//   permission's name), and a run that never comes is said on the screen as something to check in Apple Health.
// - An app cannot take Apple's permission back: Disconnect takes nothing back here. Whether KWAZO reads at all is each
//   person's own Set up, kept in their own file on the phone (`healthLink.ts`), read before anything is.
// Steps and weight come from Apple Health with 41f-ii: until then this phone says it reads neither.
import { appleRunOf, appleSessionOf, phoneAppleWholeSchema, phoneAppleWorkoutsSchema } from "@app/shared";
import type { HealthNative } from "./healthNative";
import { READ_EXERCISE } from "./watchSync";

/** The iPhone's own code (`modules/apple-health/ios/AppleHealthModule.swift`). */
export interface AppleNative {
  /** "available" where the device keeps Apple Health; "none" where it does not. */
  status(): string;
  /** This app's own bundle id. */
  ownApp(): string;
  /** Whether Apple's box has been answered for everything KWAZO reads (never what was allowed). */
  asked(): Promise<boolean>;
  /** Apple's own box, shown for the kinds not asked about before; whether it was shown and answered. */
  ask(): Promise<boolean>;
  /** The workouts begun between two times (epoch ms), read through phoneAppleWorkoutsSchema. */
  workouts(fromMs: number, toMs: number): Promise<unknown>;
  /** One workout whole, read through phoneAppleWholeSchema; null where it is gone. */
  workout(id: string): Promise<unknown>;
  /** Apple's Health app. */
  openHealth(): boolean;
}

/** Apple Health as the app's `HealthNative`; null where this copy of the app has no Apple Health code. */
export function appleHealthNative(apple: AppleNative | null): HealthNative | null {
  if (apple === null) return null;
  /** Apple's box answered while the app is open, by its own answer: Apple records it a moment after the box closes, and
   *  asked at once it can still say no on a slow iPhone (the large pretend iPhone's walk, 2026-12-13). Apple never takes
   *  an answer back, so it is kept until the app closes. */
  let answered = false;
  /** What KWAZO reads, once Apple's box has been answered for it. */
  const asked = async (): Promise<string[]> => (answered || (await apple.asked().catch(() => false)) ? [READ_EXERCISE] : []);
  const ask = async (): Promise<string[]> => {
    // True only where the box was shown and answered, or had nothing left to ask; false where Apple could not show it.
    if (await apple.ask().catch(() => false)) answered = true;
    return await asked();
  };
  return {
    status: () => apple.status(),
    ownApp: () => apple.ownApp(),
    granted: asked,
    ask,
    askAll: ask,
    sessions: async (fromMs, toMs) => {
      const listed = phoneAppleWorkoutsSchema.safeParse(await apple.workouts(fromMs, toMs));
      // A list that cannot be read is handed on as none, and said as a look cut short (never as "No new runs.").
      if (!listed.success) return null;
      // Every workout that is neither a run nor a gym workout is passed over here, and never kept or sent.
      return listed.data.flatMap((w) => {
        const session = appleSessionOf(w);
        return session === null ? [] : [session];
      });
    },
    session: async (id) => {
      const raw = await apple.workout(id);
      if (raw === null || raw === undefined) return null;
      const read = phoneAppleWholeSchema.safeParse(raw);
      // Handed on as a run that cannot be read: said once in the box, and never sent.
      if (!read.success) return { unreadable: true };
      return appleRunOf(read.data);
    },
    // Apple asks for every route at once, in its own box at Set up: never run by run.
    askRoute: () => Promise.resolve(null),
    disconnect: () => Promise.resolve(true),
    disconnectPending: () => false,
    openSettings: () => apple.openHealth(),
    openStore: () => false,
    // Apple's box links to the Privacy Policy given to the App Store, never one the app hands it.
    setPrivacyUrl: () => true,
    stepsStatus: () => "none",
    askSteps: () => Promise.resolve([]),
    stepDays: () => Promise.resolve(null),
    askWeight: () => Promise.resolve([]),
    weighIns: () => Promise.resolve(null),
    weightStatus: () => "none",
  };
}
