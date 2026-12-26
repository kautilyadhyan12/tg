// Apple Health on an iPhone (ROADMAP Stage 5 items 41f-i and 41f-ii), as the one `HealthNative` the app's own code reads
// (watchSync, workoutSync, stepsSync, weightSync, healthLink): the iPhone's own code (`modules/apple-health`) hands over
// Apple's workouts, each day's steps and the weighings, read here through their schemas and turned into the very shapes
// Android's Health Connect hands over (`appleSessionOf`, `appleRunOf`, `appleWeighInsOf` in
// packages/shared/src/appleHealth.ts), so both phones decide alike which are runs and gym workouts, and what is sent.
//
// Two things an iPhone does otherwise, and how the app stands on them:
// - Apple never tells an app what the person allowed it to read; a kind left off reads as no workouts, no steps and no
//   weighings at all. So what is "granted" here is what Apple's box has been answered for, workouts, steps and weight each
//   by the app's own name for it (Android's permissions' names), and a run, a day's steps or a weighing that never comes
//   is said on the screen as something to check in Apple Health.
// - An app cannot take Apple's permission back: Disconnect takes nothing back here. Whether KWAZO reads at all is each
//   person's own Set up, kept in their own file on the phone (`healthLink.ts`), read before anything is.
import { appleRunOf, appleSessionOf, appleWeighInsOf, phoneAppleWeighInsSchema, phoneAppleWholeSchema, phoneAppleWorkoutSchema } from "@app/shared";
import { READ_WEIGHT } from "./healthLink";
import type { HealthNative } from "./healthNative";
import { READ_STEPS } from "./stepsSync";
import { READ_EXERCISE } from "./watchSync";

/** What Apple's box is asked about: workouts with their routes, heart rate, distance and calories (41f-i); steps; weight. */
export type AppleKind = "workouts" | "steps" | "weight";
const KINDS: readonly AppleKind[] = ["workouts", "steps", "weight"];
/** Each kind by the name the app's own code reads for it, Android's permission's. */
const READ_OF: Record<AppleKind, string> = { workouts: READ_EXERCISE, steps: READ_STEPS, weight: READ_WEIGHT };

/** The iPhone's own code (`modules/apple-health/ios/AppleHealthModule.swift`). */
export interface AppleNative {
  /** "available" where the device keeps Apple Health; "none" where it does not. */
  status(): string;
  /** This app's own bundle id. */
  ownApp(): string;
  /** Whether Apple's box has been answered for that kind (never what was allowed); rejected where Apple could not say. */
  asked(what: AppleKind): Promise<boolean>;
  /** Apple's own box for everything KWAZO reads ("all") or one kind, shown for the kinds not asked about before; whether it
   *  was shown and answered. */
  ask(what: AppleKind | "all"): Promise<boolean>;
  /** The workouts begun between two times (epoch ms), each read through phoneAppleWorkoutSchema. */
  workouts(fromMs: number, toMs: number): Promise<unknown>;
  /** One workout whole, read through phoneAppleWholeSchema; null where it is gone. */
  workout(id: string): Promise<unknown>;
  /** The last `days` days' step totals, as Apple Health adds them up, read through phoneStepDaysSchema. */
  stepDays(days: number): Promise<unknown>;
  /** The weighings saved between two times (epoch ms), read through phoneAppleWeighInsSchema. */
  weighIns(fromMs: number, toMs: number): Promise<unknown>;
  /** Apple's Health app. */
  openHealth(): boolean;
}

/** Apple Health as the app's `HealthNative`; null where this copy of the app has no Apple Health code. */
export function appleHealthNative(apple: AppleNative | null): HealthNative | null {
  if (apple === null) return null;
  /** The kinds Apple's box was answered for while the app is open, by the box's own answer or Apple's word: Apple records
   *  the box's answer a moment after it closes, and asked at once it can still say no on a slow iPhone (the large pretend
   *  iPhone's walk, 2026-12-13). Apple never takes an answer back, so each is kept until the app closes. */
  const answered = new Set<AppleKind>();
  /** Whether Apple's box has been answered for `kind`; rejected where Apple could not say. */
  const isAnswered = async (kind: AppleKind): Promise<boolean> => {
    if (answered.has(kind)) return true;
    if (!(await apple.asked(kind))) return false;
    answered.add(kind);
    return true;
  };
  /** What KWAZO reads, of what Apple's box has been answered for. Rejected where Apple could not say: the callers keep
   *  everybody's answers as they were, and read nothing (`weightSync`'s phase, round one of 40c's H1). */
  const granted = async (): Promise<string[]> => {
    const out: string[] = [];
    for (const kind of KINDS) {
      if (await isAnswered(kind)) out.push(READ_OF[kind]);
    }
    return out;
  };
  const ask = async (what: AppleKind | "all"): Promise<string[]> => {
    // True only where the box was shown and answered, or had nothing left to ask; false where Apple could not show it.
    if (await apple.ask(what).catch(() => false)) {
      for (const kind of what === "all" ? KINDS : [what]) answered.add(kind);
    }
    // Kind by kind: Apple failing to say about one kind never hides another the box has just been answered for, so a
    // person's yes is never kept as a no (41f-ii's round one, H1).
    const out: string[] = [];
    for (const kind of KINDS) {
      if (await isAnswered(kind).catch(() => false)) out.push(READ_OF[kind]);
    }
    return out;
  };
  return {
    status: () => apple.status(),
    ownApp: () => apple.ownApp(),
    granted,
    unasked: async () => {
      const out: string[] = [];
      for (const kind of KINDS) {
        if (!(await isAnswered(kind))) out.push(READ_OF[kind]);
      }
      return out;
    },
    ask: () => ask("workouts"),
    askAll: () => ask("all"),
    sessions: async (fromMs, toMs) => {
      const listed: unknown = await apple.workouts(fromMs, toMs);
      // A list that cannot be read is handed on as none, and said as a look cut short (never as "No new runs.").
      if (!Array.isArray(listed)) return null;
      // Every workout that is neither a run nor a gym workout is passed over here, and never kept or sent. One that cannot
      // be read is handed on as that, so it holds up none of the others (40f, L5).
      return listed.flatMap((one: unknown): unknown[] => {
        const w = phoneAppleWorkoutSchema.safeParse(one);
        if (!w.success) return [{ unreadable: true }];
        const session = appleSessionOf(w.data);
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
    // Every iPhone with Apple Health counts its own steps.
    stepsStatus: () => apple.status(),
    askSteps: () => ask("steps"),
    // Read through phoneStepDaysSchema by stepsSync, as Android's are.
    stepDays: (days) => apple.stepDays(days),
    askWeight: () => ask("weight"),
    weighIns: async (fromMs, toMs) => {
      const read = phoneAppleWeighInsSchema.safeParse(await apple.weighIns(fromMs, toMs));
      // A list that cannot be read: nothing is sent, and it is read again on the next look.
      if (!read.success) throw new Error("Apple Health's weighings could not be read");
      return appleWeighInsOf(read.data);
    },
  };
}
