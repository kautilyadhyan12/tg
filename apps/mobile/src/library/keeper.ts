import { PLANNED_WORKOUT_LIMITS } from "@app/shared";
import { plannedOf, type MyWorkout, type MyWorkoutStore, type Plan } from "./myWorkout";
import { savedState, type Planned, type SavedStore } from "./savedWorkouts";

// A workout saves itself (ROADMAP Stage 5 64c; Kd, 2026-12-01, `rulings/2026-12-01-63f.md`). Every change to a named My
// Workout is kept as one of the person's saved workouts, a short pause after the last change, with no Save button and no
// "Save changes?" question. One keeper for each person, whichever part of the Workout tab is open, so two parts never
// save one new workout twice. It reads My Workout and the saved list as they are at the moment it saves, never as they
// were when the pause began, so a workout loaded meanwhile is never saved over the one before it.

/** How long after the last change a workout saves itself; a test may shorten it. */
export const keepTiming = { pauseMs: 1500 };
const SETS_MOST = PLANNED_WORKOUT_LIMITS.setsMost;

/** What the line under Start workout says. `none`: nothing to say (empty, or the Library not read yet). `unnamed`: it
 *  saves once it has a name. `saving`: a change waits for its pause, is being kept, or waits for the person's list to be
 *  known. `saved`: My Workout is exactly the saved workout it holds. `full`: a new one, and the person has as many saved
 *  workouts as they may keep. `tooMany`: more sets than a saved workout holds. `lost`: this change could not be kept (the
 *  phone's waiting list full, or the server refused it); the next change, or Try again, tries again. */
export type KeepLine =
  | { kind: "none" }
  | { kind: "unnamed" }
  | { kind: "saving" }
  | { kind: "saved" }
  | { kind: "full"; most: number }
  | { kind: "tooMany"; sets: number }
  | { kind: "lost" };

/** What the keeper decides from. `planned`: My Workout as a saved workout would hold it (`toPlanned`); `startOf`: an
 *  exercise's starting numbers in the Library; `libraryReady`: the Library has been read (until then every exercise
 *  would read as gone, and nothing is saved). */
export interface KeepFacts {
  workout: MyWorkout;
  planned: Planned;
  startOf: (id: string) => Plan | null;
  libraryReady: boolean;
  view: ReturnType<SavedStore["view"]>;
}

/** What My Workout needs, as a rule. `save`: a change to keep now. `gone`: the saved workout it holds was deleted, here or
 *  on another device, so it lets go of it. `refused`: the server would not take its newest save (past the most a person
 *  may keep, or a shape it refuses), so it lets go of the saved workout it never became, keeping its name. */
export interface KeepNeed {
  line: KeepLine;
  save: boolean;
  gone: boolean;
  refused: boolean;
}

export function keepNeed(f: KeepFacts): KeepNeed {
  const say = (line: KeepLine, save = false): KeepNeed => ({ line, save, gone: false, refused: false });
  const nothing = say({ kind: "none" });
  const w = f.workout;
  if (!f.libraryReady || w.items.length === 0) return nothing;
  if (w.name.trim() === "") return say({ kind: "unnamed" });
  if (f.planned.exercises.length === 0) return nothing;
  if (f.planned.sets > SETS_MOST) return say({ kind: "tooMany", sets: f.planned.sets });
  // The list not known yet (a phone that never kept one, before the server answers): it saves once it is.
  if (!f.view.known) return say({ kind: "saving" });
  const { linked, same } = savedState(w, f.view.list, f.startOf);
  if (w.from !== null && linked === null) {
    if (f.view.refused.some((r) => r.savedId === w.from)) return { ...nothing, refused: true };
    // Not in the list the phone holds: deleted. Only once the server's list is heard, so a copy that is only behind never
    // takes a person's workout away; until then nothing is saved under it.
    return f.view.heard ? { ...nothing, gone: true } : nothing;
  }
  if (linked !== null && same) return say({ kind: "saved" });
  if (w.from === null && f.view.most > 0 && f.view.list.length >= f.view.most) return say({ kind: "full", most: f.view.most });
  return say({ kind: "saving" }, true);
}

/** One change, as text: the same text is the same change. */
export function changeKey(w: MyWorkout, planned: Planned): string {
  return JSON.stringify([w.from, w.name.trim(), planned.exercises.map((e) => [e.exercise, e.measuredIn, e.sets.map((s) => [s.target, s.weightGrams, s.restSeconds])])]);
}

/** What the keeper reads, live, each time it decides or saves. */
export interface KeeperParts {
  mine: Pick<MyWorkoutStore, "workout" | "epoch" | "link" | "forget">;
  saved: SavedStore;
  /** `toPlanned` over the newest Library. */
  plannedOf: (w: MyWorkout) => Planned;
  startOf: (id: string) => Plan | null;
  libraryReady: boolean;
}

export interface Timers {
  set: (run: () => void, ms: number) => unknown;
  clear: (handle: unknown) => void;
}

export interface Keeper {
  /** The newest parts: a change waiting to be kept starts its pause again; one already kept, or nothing to keep, stops it. */
  see: (parts: KeeperParts) => void;
  /** What the line says, from these parts. */
  lineFor: (parts: KeeperParts) => KeepLine;
  /** Keeps at once whatever waits for its pause, and waits for a save already going: before another workout takes My
   *  Workout's place, when the app goes to the background, and when the person asks to save. A change the phone could not
   *  keep is tried again. Answers what the line says after it. */
  flush: () => Promise<KeepLine>;
  watch: (told: () => void) => () => void;
  /** Moves on when what `lineFor` says may have changed without new parts. */
  version: () => number;
}

const realTimers: Timers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => {
    clearTimeout(handle as ReturnType<typeof setTimeout>);
  },
};

export function createKeeper(owner: string, timers: Timers = realTimers): Keeper {
  let parts: KeeperParts | null = null;
  let timer: unknown = null;
  let timerKey: string | null = null;
  let running: Promise<void> | null = null;
  let again = false;
  // A change the phone could not keep (its waiting list full, or a broken shape): said, and not tried again until it changes.
  let lostKey: string | null = null;
  let ver = 0;
  const watchers = new Set<() => void>();
  const tell = () => {
    ver += 1;
    for (const w of [...watchers]) w();
  };
  const askedAgain = (): boolean => again;

  /** Somebody else's saved workouts are never written from this person's My Workout. */
  const mineOnly = (p: KeeperParts | null): KeeperParts | null => (p !== null && p.saved.owner === owner ? p : null);

  const factsOf = (p: KeeperParts) => {
    const workout = p.mine.workout();
    const planned = p.plannedOf(workout);
    return { workout, planned, need: keepNeed({ workout, planned, startOf: p.startOf, libraryReady: p.libraryReady, view: p.saved.view() }) };
  };

  const stopTimer = () => {
    if (timer !== null) timers.clear(timer);
    timer = null;
    timerKey = null;
  };

  async function once(): Promise<void> {
    const p = mineOnly(parts);
    if (p === null) return;
    const { workout: w, planned, need } = factsOf(p);
    if (!need.save) return;
    const key = changeKey(w, planned);
    if (key === lostKey) return;
    const epoch = p.mine.epoch();
    const name = w.name.trim();
    const result = await p.saved.save({ savedId: w.from, name, exercises: planned.exercises });
    if (result.kept === "lost") {
      lostKey = key;
      tell();
      return;
    }
    // Named as this saved workout only while it is still the workout that was saved: another loaded meanwhile is left alone.
    if (p.mine.epoch() === epoch && (w.from === null || p.mine.workout().from === w.from)) {
      p.mine.link(result.savedId, { editedAt: result.editedAt, name, exercises: plannedOf(w, p.startOf) }, epoch);
    }
  }

  /** One save at a time, the same for every part of the tab: a new workout is never given two ids. */
  function run(): Promise<void> {
    if (running !== null) {
      again = true;
      return running;
    }
    running = (async () => {
      try {
        do {
          again = false;
          await once();
        } while (askedAgain());
      } finally {
        running = null;
      }
    })();
    return running;
  }

  function see(next: KeeperParts): void {
    const p = mineOnly(next);
    if (p === null) return;
    parts = p;
    const { workout, planned, need } = factsOf(p);
    if (need.gone) {
      stopTimer();
      p.mine.forget();
      return;
    }
    if (need.refused) {
      // Not tried again as a new one until it changes: the person reads why, and Try again asks once more.
      stopTimer();
      lostKey = changeKey({ ...workout, from: null }, planned);
      p.mine.link(null, null);
      tell();
      return;
    }
    const key = need.save ? changeKey(workout, planned) : null;
    if (key === null || key === lostKey) {
      stopTimer();
      return;
    }
    if (key === timerKey) return;
    stopTimer();
    timerKey = key;
    timer = timers.set(() => {
      timer = null;
      timerKey = null;
      void run();
    }, keepTiming.pauseMs);
  }

  function lineFor(next: KeeperParts): KeepLine {
    const p = mineOnly(next);
    if (p === null) return { kind: "none" };
    const { workout, planned, need } = factsOf(p);
    return need.save && changeKey(workout, planned) === lostKey ? { kind: "lost" } : need.line;
  }

  return {
    see,
    lineFor,
    flush: async () => {
      const pending = timer !== null;
      stopTimer();
      if (lostKey !== null) {
        lostKey = null;
        tell();
      }
      if (running !== null) await running;
      const p = mineOnly(parts);
      if (p === null) return { kind: "none" };
      if (pending || factsOf(p).need.save) await run();
      return lineFor(p);
    },
    watch: (told) => {
      watchers.add(told);
      return () => {
        watchers.delete(told);
      };
    },
    version: () => ver,
  };
}

const keepers = new WeakMap<object, Keeper>();

/** The one keeper of this person's My Workout on this phone. */
export function keeperFor(owner: string, mine: object): Keeper {
  const kept = keepers.get(mine);
  if (kept !== undefined) return kept;
  const made = createKeeper(owner);
  keepers.set(mine, made);
  return made;
}
