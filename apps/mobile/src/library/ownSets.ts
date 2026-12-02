import {
  ownSetsEntrySchema,
  ownSetsKeptSchema,
  ownSetsListSchema,
  ownSetsWrittenSchema,
  SAVED_EDITED_AHEAD,
  savedEditedAheadSchema,
  type OwnSetsEntry,
  type PhoneLibraryEntry,
} from "@app/shared";
import type { Answer, Request, Shape } from "../session/calls";
import type { TextStore } from "../screens/food/outbox";
import { FIRST_WAIT_MS, LONGEST_WAIT_MS } from "../session/waitingList";
import { SETS_MOST, type Plan } from "./myWorkout";
import { editedAtFor } from "./savedWorkouts";
import { startPlan } from "./workoutSetup";

// A person's own numbers for each exercise (ROADMAP Stage 5 63g): the sets, reps or time, weight and rest they set on an
// exercise's page. The Library's starting numbers stand until they change one; Back to suggested goes back to those. Kept
// on the phone in a file of their own first (`own-sets-<id>.json`), so no lost signal loses a change, then on their
// account, so a new phone has them. Only the newest change of each exercise waits: the server keeps the newest by its
// time, so a late send never undoes a newer one, and a change sent twice is one.

export const OWN_SETS_PATH = "/v1/training/own-sets";
export const ownSetsPath = (exercise: string): string => `${OWN_SETS_PATH}/${encodeURIComponent(exercise)}`;

type SignedIn = <T>(request: Omit<Request, "token">, shape: Shape<T>) => Promise<Answer<T>>;

// ---- The rules, pure ----

/** The person's own numbers for this exercise: only where they were set for this exercise, in the unit the Library
 *  measures it in now, and no more sets than the phone gives one. Null otherwise, and the Library's numbers stand: a
 *  time exercise never starts on reps. */
export function ownPlanOf(entry: PhoneLibraryEntry, own: OwnSetsEntry | undefined): Plan | null {
  if (own === undefined || own.exercise !== entry.id || own.plan === null) return null;
  if (own.plan.measuredIn !== entry.set.measuredIn || own.plan.sets.length > SETS_MOST) return null;
  return { measuredIn: own.plan.measuredIn, sets: own.plan.sets };
}

/** The numbers an exercise starts on: the person's own, else the Library's; null for one the phone cannot read. */
export function numbersOf(entry: PhoneLibraryEntry, own: OwnSetsEntry | undefined): Plan | null {
  return ownPlanOf(entry, own) ?? startPlan(entry);
}

/** The same numbers: the same unit, and every set's target, weight and rest, in order. */
export function samePlan(a: Plan, b: Plan): boolean {
  return (
    a.measuredIn === b.measuredIn &&
    a.sets.length === b.sets.length &&
    a.sets.every((s, i) => {
      const t = b.sets[i];
      return t !== undefined && s.target === t.target && s.weightGrams === t.weightGrams && s.restSeconds === t.restSeconds;
    })
  );
}

/** What a box closing on an exercise's page keeps: null (the Library's) where the numbers are the Library's starting
 *  numbers; else the numbers; nothing where they are those it opened on, unless the person's own numbers are held
 *  (`holdsOwn`) and these are the Library's, so own numbers that happen to match the Library's still go and the
 *  exercise follows the Library from then on. */
export function keptFrom(entry: PhoneLibraryEntry, opened: Plan, closed: Plan, holdsOwn = false): { keep: false } | { keep: true; plan: Plan | null } {
  const start = startPlan(entry);
  const isStart = start !== null && samePlan(start, closed);
  if (samePlan(opened, closed) && !(holdsOwn && isStart)) return { keep: false };
  return { keep: true, plan: isStart ? null : closed };
}

/** One exercise's numbers as the person sees them; `onPhone`: the change is still waiting for the server. */
export type OwnShown = OwnSetsEntry & { onPhone: boolean };

/** What the person sees: what the server last gave, each change still on the phone laid over it, unless the server
 *  already holds a newer change of that exercise (made on another phone). */
export function shownOwn(heard: readonly OwnSetsEntry[], waiting: readonly OwnSetsEntry[]): ReadonlyMap<string, OwnShown> {
  const shown = new Map<string, OwnShown>(heard.map((e) => [e.exercise, { ...e, onPhone: false }]));
  for (const w of waiting) {
    const old = shown.get(w.exercise);
    if (old === undefined || Date.parse(w.editedAt) > Date.parse(old.editedAt)) shown.set(w.exercise, { ...w, onPhone: true });
  }
  return shown;
}

/** Entries read one by one: one that cannot be read is left out, and of an exercise twice the newest is kept. */
function readEntries(raw: readonly unknown[]): OwnSetsEntry[] {
  const out = new Map<string, OwnSetsEntry>();
  for (const one of raw) {
    const ok = ownSetsEntrySchema.safeParse(one);
    if (!ok.success) continue;
    const old = out.get(ok.data.exercise);
    if (old === undefined || Date.parse(ok.data.editedAt) > Date.parse(old.editedAt)) out.set(ok.data.exercise, ok.data);
  }
  return [...out.values()];
}

// ---- The store ----

export interface OwnSetsView {
  byExercise: ReadonlyMap<string, OwnShown>;
  /** The account's list has been heard on this phone, now or on an earlier day: until then the numbers shown are the
   *  Library's, which may not be what the account holds, so the page never calls them suggested. */
  known: boolean;
}

export interface OwnSetsStore {
  ready: Promise<void>;
  view: () => OwnSetsView;
  watch: (told: () => void) => () => void;
  /** Keeps an exercise's numbers (null: the Library's again) on the phone, then sends them. */
  set: (exercise: string, plan: Plan | null) => Promise<void>;
  /** Sends what waits. Unless `now`, a try soon after one the server did not answer waits its turn: 15 s, then twice as
   *  long each time, up to 5 minutes. */
  send: (now?: boolean) => Promise<void>;
  /** Asks the server for the person's numbers. */
  refresh: () => Promise<void>;
  stop: () => void;
}

export interface OwnSetsSetup {
  file: TextStore;
  signedIn: SignedIn;
  clock?: () => number;
}

export function createOwnSetsStore(setup: OwnSetsSetup): OwnSetsStore {
  const clock = setup.clock ?? Date.now;
  let heard: OwnSetsEntry[] = [];
  let waiting: OwnSetsEntry[] = [];
  // "failed": the file could not be read, so it is never written over in this run; it may still hold what waits.
  let read: "waiting" | "done" | "failed" = "waiting";
  // The account's list heard on this phone, kept in the file so a later day knows it without signal.
  let listed = false;
  const flags = { stopped: false };
  // Moves on with every change the phone or the server makes, so a list asked for before it is never laid over it.
  let gen = 0;
  let wait = { ms: 0, until: 0 };
  const listeners = new Set<() => void>();
  let writing: Promise<void> = Promise.resolve();
  let view: OwnSetsView = { byExercise: new Map(), known: false };
  const isStopped = (): boolean => flags.stopped;
  const genNow = (): number => gen;

  const changed = () => {
    view = { byExercise: shownOwn(heard, waiting), known: listed };
    for (const l of [...listeners]) l();
  };
  const keepFile = () => {
    if (read !== "done") return;
    const text = JSON.stringify({ v: 1, listed, heard, waiting });
    writing = writing.then(() => setup.file.write(text)).catch(() => undefined);
  };
  const took = (e: OwnSetsEntry) => {
    heard = [...heard.filter((h) => h.exercise !== e.exercise), e];
  };
  /** The change taken off the list, unless a newer one of that exercise came while it was on its way. */
  const sent = (e: OwnSetsEntry) => {
    waiting = waiting.filter((w) => w.exercise !== e.exercise || w.editedAt !== e.editedAt);
  };

  const ready = (async () => {
    try {
      const text = await setup.file.read();
      if (text !== null) {
        try {
          const frame = ownSetsKeptSchema.parse(JSON.parse(text));
          heard = readEntries(frame.heard);
          waiting = readEntries(frame.waiting);
          listed = frame.listed === true;
        } catch {
          heard = [];
          waiting = [];
          listed = false;
        }
      }
      read = "done";
    } catch {
      read = "failed";
    }
    changed();
  })();

  /** One change to the server. "done": the server answered for it; "later": not now; "dropped": it never will. */
  async function sendOne(e: OwnSetsEntry, again: boolean): Promise<"done" | "later" | "dropped"> {
    const answer = await setup.signedIn({ method: "PUT", path: ownSetsPath(e.exercise), body: { editedAt: e.editedAt, plan: e.plan } }, ownSetsWrittenSchema);
    if (answer.kind === "ok") {
      if (answer.data.status === "unchanged" && Date.parse(answer.data.editedAt) !== Date.parse(e.editedAt)) {
        // The server holds a newer change, made on another phone: this one is set aside and the list read again.
        sent(e);
        gen += 1;
        void refresh();
        return "done";
      }
      took({ ...e, editedAt: answer.data.editedAt });
      sent(e);
      gen += 1;
      return "done";
    }
    if (answer.kind === "no_answer") return "later";
    const ahead = answer.error === SAVED_EDITED_AHEAD ? savedEditedAheadSchema.safeParse(answer.body) : null;
    if (again && ahead?.success === true) {
      // A phone whose clock runs fast: stamped again with the server's own time, still after what the phone last heard.
      const held = heard.find((h) => h.exercise === e.exercise)?.editedAt ?? null;
      const stamped = { ...e, editedAt: editedAtFor(Date.parse(ahead.data.serverTime), held) };
      waiting = waiting.map((w) => (w.exercise === e.exercise && w.editedAt === e.editedAt ? stamped : w));
      return sendOne(stamped, false);
    }
    // Not now, as for a saved workout (`readSaveRefusal`): an exercise the server does not know yet (422) is sent again later.
    if (answer.status === 401 || answer.status === 422 || answer.status === 429 || answer.status >= 500 || answer.error === SAVED_EDITED_AHEAD) return "later";
    // A broken phone's change: it would be refused again. What the account holds stands.
    sent(e);
    return "dropped";
  }

  let sending: Promise<void> | null = null;
  // A send asked for while one goes on: it goes on once more, for a change made meanwhile. Read through a function.
  let more = false;
  const askedAgain = (): boolean => more;
  function send(now = false): Promise<void> {
    if (sending !== null) {
      more = true;
      return sending;
    }
    sending = (async () => {
      try {
        await ready;
        do {
          more = false;
          if (isStopped() || waiting.length === 0) return;
          if (!now && clock() < wait.until) return;
          for (const e of [...waiting]) {
            if (isStopped()) return;
            const result = await sendOne(e, true);
            keepFile();
            changed();
            if (result === "later") {
              const ms = wait.ms === 0 ? FIRST_WAIT_MS : Math.min(LONGEST_WAIT_MS, wait.ms * 2);
              wait = { ms, until: clock() + ms };
              return;
            }
            wait = { ms: 0, until: 0 };
          }
          now = true;
        } while (askedAgain());
      } finally {
        sending = null;
      }
    })();
    return sending;
  }

  let refreshing: Promise<void> | null = null;
  function refresh(): Promise<void> {
    refreshing ??= (async () => {
      try {
        await ready;
        // A list asked for before a change was answered is asked for again, a few times at most.
        for (let tries = 0; tries < 3; tries += 1) {
          const asked = genNow();
          const answer = await setup.signedIn({ method: "GET", path: OWN_SETS_PATH }, ownSetsListSchema);
          if (isStopped() || answer.kind !== "ok") return;
          if (asked !== genNow()) continue;
          heard = readEntries(answer.data.ownSets);
          listed = true;
          keepFile();
          changed();
          return;
        }
      } finally {
        refreshing = null;
      }
    })();
    return refreshing;
  }

  return {
    ready,
    view: () => view,
    watch: (told) => {
      listeners.add(told);
      return () => {
        listeners.delete(told);
      };
    },
    set: async (exercise, plan) => {
      await ready;
      if (isStopped()) return;
      const held = view.byExercise.get(exercise)?.editedAt ?? null;
      const ok = ownSetsEntrySchema.safeParse({ exercise, editedAt: editedAtFor(clock(), held), plan: plan === null ? null : { measuredIn: plan.measuredIn, sets: plan.sets } });
      if (!ok.success) return;
      waiting = [...waiting.filter((w) => w.exercise !== exercise), ok.data];
      gen += 1;
      keepFile();
      changed();
      void send(true);
    },
    send,
    refresh,
    stop: () => {
      flags.stopped = true;
    },
  };
}
