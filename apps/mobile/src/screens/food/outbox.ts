import {
  MEAL_OUTBOX_MOST,
  mealOutboxEntrySchema,
  mealOutboxRefusedSchema,
  type Meal,
  type MealOutboxEntry,
  type MealOutboxRefused,
  type WaitingChange,
  type WaitingMeal,
} from "@app/shared";

// What the person logs is kept on the phone until the server has it (CLAUDE.md §4; spec Part 6
// §16.3). Each meal, and each removal of one, is written to the phone's own file BEFORE anything is
// sent, and sent one at a time in the order it was made, so a removal always follows its meal's save.
// A save carries the meal's own id: sent twice, the server keeps one meal (32a), and a meal removed
// there keeps its id, so a late save of it keeps nothing (0169). A meal removed before it was ever
// sent is simply dropped and never reaches the server.
// A change to a saved meal (32b-ii-a) is kept the same way, after the meal's save, and carries an id
// of its own: sent twice, the server makes it once (0172).

/** Where the file lives: the phone's own, or a test's. `aside` keeps a copy of a file that could not
 *  all be read, before it is written over. */
export interface TextStore {
  read: () => Promise<string | null>;
  write: (text: string) => Promise<void>;
  aside?: (text: string) => Promise<void>;
}

/** What became of one send. `later`: no answer, or the server cannot take it now; tried again, and
 *  nothing after it is sent before it. `refused`: the server will never take it, and says why. `fault`:
 *  the server failed on it with a fault in its own code, which the same send will meet again: it is tried
 *  again, and what comes after it that is not its own meal's is sent meanwhile (the food hunt's A5). */
export type SendResult = { kind: "done"; meal?: Meal } | { kind: "later" } | { kind: "refused"; message: string } | { kind: "fault" };

/** A meal the server would not take, or still failed on a day after its first fault. */
export const REFUSED_WORDS = "This meal couldn’t be saved. Add it again.";
/** A change the server would not take, or still failed on a day after its first fault. */
export const CHANGE_REFUSED = "Open the meal and make the change again.";
/** How long a send the server keeps failing on is tried before it is said as refused: long enough for a
 *  fault on the server to be mended, and every one of them reaches Sentry. A removal is tried for ever. */
export const FAULT_DAY_MS = 24 * 60 * 60 * 1000;
/** How long a send the server just failed on rests before it is tried again, while the rest go on: every
 *  fault is a 500 the server reports, and the list is sent again every 15 seconds (round one, Low 2). */
export const FAULT_REST_MS = 5 * 60 * 1000;

/** The meal an entry is for: a change or a removal never goes before its own meal's save. */
const mealOf = (entry: MealOutboxEntry): string => (entry.kind === "save" ? entry.meal.id : entry.kind === "change" ? entry.change.id : entry.id);

export interface Sender {
  save: (meal: WaitingMeal) => Promise<SendResult>;
  remove: (id: string) => Promise<SendResult>;
  change: (change: WaitingChange) => Promise<SendResult>;
}


/** What a waiting meal's save sends: a photo's meal as the scan's save, whose name the server keeps
 *  from the scan (33b-i); any other as typed. */
export function saveBody(meal: WaitingMeal): unknown {
  if (meal.scanToken === undefined) return meal.body;
  const { id, takenAt, mealType, items } = meal.body;
  return { id, takenAt, ...(mealType === undefined ? {} : { mealType }), items, scanToken: meal.scanToken };
}

/** A meal the server would not take, said on the Food screen until the person presses OK. */
export type Refused = MealOutboxRefused;

export interface OutboxView {
  /** Meals the server does not have yet, and is not to lose. */
  waiting: WaitingMeal[];
  /** Meals the server has just taken, as it keeps them, held until every page's read of the day has them. */
  landed: Meal[];
  /** Meals removed here that some page's read of the day may still hold: hidden from the day. */
  removing: ReadonlySet<string>;
  /** What a read of the day begun after `upTo` sends may not hold yet. Each page asks for its own read, never for another
   *  page's: one page's read having a meal says nothing of the next one's (43h's round one, H1). */
  since: (upTo: number) => Held;
  /** Changes to saved meals the server does not have yet, each meal's in the order made. */
  changing: ReadonlyMap<string, readonly WaitingChange[]>;
  refused: Refused[];
  /** Bumped each time the server took something, so the day is read again. */
  sent: number;
  /** The last write of the file failed: what waits is held in memory only, and written again. */
  unsaved: boolean;
}

/** `unseen`: sends the server took whose meal did not come back with its answer, so only a newer read can show them. */
export interface Held { landed: Meal[]; removing: ReadonlySet<string>; unseen: number }

/** One page's reading of the day. */
export interface DayReader {
  /** Its read that began when `sent` was `upTo` has come back: what landed or was removed by then is in it. */
  settle: (upTo: number) => void;
  /** The page is gone. */
  leave: () => void;
}

export interface Outbox {
  /** Reads the file; until it is read nothing is written or sent. */
  start: () => Promise<void>;
  view: () => OutboxView;
  subscribe: (listener: () => void) => () => void;
  /** false: the file already holds as many as it may, and the meal is not kept. */
  add: (meal: WaitingMeal) => Promise<boolean>;
  remove: (id: string) => Promise<void>;
  /** A change to a meal, kept after everything waiting, so after the meal's own save. false: the file
   *  already holds as many as it may, and the change is not kept. */
  change: (change: WaitingChange) => Promise<boolean>;
  /** Sends what is waiting, in order, until the server cannot take more just now. */
  send: () => Promise<void>;
  forget: (id: string) => void;
  /** A page begins to read the day: what lands or is removed is held until its read, and every other page's, has it. */
  reader: () => DayReader;
  /** No more sends: the person signed out, or somebody else signed in. */
  stop: () => void;
}

/** The entries and refusals a file holds, each read on its own; `whole` false when anything in it
 *  could not be read. */
export function readOutboxFile(text: string): { entries: MealOutboxEntry[]; refused: Refused[]; whole: boolean } {
  let raw: unknown = null;
  try {
    raw = JSON.parse(text);
  } catch {
    return { entries: [], refused: [], whole: false };
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return { entries: [], refused: [], whole: false };
  const version: unknown = Reflect.get(raw, "version");
  const rawEntries: unknown = Reflect.get(raw, "entries");
  const rawRefused: unknown = Reflect.get(raw, "refused");
  const entryList: unknown[] = Array.isArray(rawEntries) ? rawEntries : [];
  const refusedList: unknown[] = Array.isArray(rawRefused) ? rawRefused : [];
  const entries = entryList.flatMap((e) => {
    const parsed = mealOutboxEntrySchema.safeParse(e);
    return parsed.success ? [parsed.data] : [];
  });
  const refused = refusedList.flatMap((r) => {
    const parsed = mealOutboxRefusedSchema.safeParse(r);
    return parsed.success ? [parsed.data] : [];
  });
  const whole =
    version === 1 &&
    Array.isArray(rawEntries) &&
    (rawRefused === undefined || Array.isArray(rawRefused)) &&
    entries.length === entryList.length &&
    refused.length === refusedList.length;
  return { entries, refused, whole };
}

/** `now`: the phone's clock, in ms; a test's stand-in. */
export function createOutbox(store: TextStore, sender: Sender, now: () => number = Date.now): Outbox {
  let entries: MealOutboxEntry[] = [];
  let refused: Refused[] = [];
  let landed: { seq: number; meal: Meal }[] = [];
  let gone: { seq: number; id: string }[] = [];
  /** The sends the server took and whose meal its answer did not show. */
  let unseen: number[] = [];
  /** The newest read each page has had back, as the number of sends it began after. */
  const readers = new Map<symbol, number>();
  let sent = 0;
  let started = false;
  // Read through objects and functions: a send that awaits sees what changed meanwhile.
  const flags = { stopped: false, again: false, unsaved: false };
  const stopped = (): boolean => flags.stopped;
  const askedAgain = (): boolean => flags.again;
  const unsaved = (): boolean => flags.unsaved;
  let running: Promise<void> | null = null;
  let saving: Promise<void> = Promise.resolve();
  let view: OutboxView = makeView();
  const listeners = new Set<() => void>();
  /** When each entry last met a fault, in this run of the app. */
  const lastFault = new WeakMap<MealOutboxEntry, number>();

  function makeView(): OutboxView {
    const removing = new Set<string>(gone.map((g) => g.id));
    for (const e of entries) if (e.kind === "remove") removing.add(e.id);
    const waiting = entries.flatMap((e) => (e.kind === "save" && !removing.has(e.meal.id) ? [e.meal] : []));
    const shown = landed.filter((l) => !removing.has(l.meal.id)).map((l) => l.meal);
    const changing = new Map<string, WaitingChange[]>();
    for (const e of entries) {
      if (e.kind !== "change" || removing.has(e.change.id)) continue;
      changing.set(e.change.id, [...(changing.get(e.change.id) ?? []), e.change]);
    }
    const asked = entries.flatMap((e) => (e.kind === "remove" ? [e.id] : []));
    const [landedNow, goneNow, unseenNow] = [landed, gone, unseen];
    const since = (upTo: number): Held => ({
      landed: landedNow.filter((l) => l.seq > upTo && !removing.has(l.meal.id)).map((l) => l.meal),
      removing: new Set<string>([...asked, ...goneNow.filter((g) => g.seq > upTo).map((g) => g.id)]),
      unseen: unseenNow.filter((seq) => seq > upTo).length,
    });
    return { waiting, landed: shown, removing, since, changing, refused, sent, unsaved: flags.unsaved };
  }

  /** Lets go of what every page's own read has. With no page reading the day, everything is held for the next. */
  function letGo() {
    if (readers.size === 0) return;
    const least = Math.min(...readers.values());
    const before = landed.length + gone.length + unseen.length;
    landed = landed.filter((l) => l.seq > least);
    gone = gone.filter((g) => g.seq > least);
    unseen = unseen.filter((seq) => seq > least);
    if (landed.length + gone.length + unseen.length !== before) changed();
  }

  function changed() {
    view = makeView();
    for (const listener of listeners) listener();
  }

  /** One write at a time, in order, each the whole list as it is now. A failed write never ends the
   *  writing: the next one writes everything again. None before the file is read, which would write
   *  over the meals it holds. */
  function keep(): Promise<void> {
    if (!started) return saving;
    saving = saving.then(async () => {
      const text = JSON.stringify({ version: 1, entries, refused });
      let failed = false;
      try {
        await store.write(text);
      } catch {
        failed = true;
      }
      if (failed !== flags.unsaved) {
        flags.unsaved = failed;
        changed();
      }
    });
    return saving;
  }

  /** Sends in order until the list is empty or the server cannot take the next. A meal the server
   *  failed on, in this pass or a moment ago, is stepped over with everything else of its own, and the
   *  rest go on. */
  async function drain(): Promise<void> {
    if (unsaved()) await keep();
    const resting = (e: MealOutboxEntry): boolean => now() - (lastFault.get(e) ?? Number.NEGATIVE_INFINITY) < FAULT_REST_MS;
    const faulted = new Set<string>(entries.filter(resting).map(mealOf));
    for (;;) {
      const head = entries.find((e) => !faulted.has(mealOf(e)));
      if (head === undefined || stopped()) return;
      // Marked before the first wait: a removal made from here on is sent after this save.
      const sending = head.kind === "save" ? head.meal : head.kind === "change" ? head.change : null;
      if (sending !== null && !sending.tried) {
        sending.tried = true;
        await keep();
        if (stopped()) return;
      }
      const answer =
        head.kind === "save" ? await sender.save(head.meal) : head.kind === "change" ? await sender.change(head.change) : await sender.remove(head.id);
      if (stopped() || answer.kind === "later") return;
      let result: Exclude<SendResult, { kind: "fault" | "later" }>;
      if (answer.kind === "fault") {
        // Marked on the entry itself, as `tried` is, and kept: the first fault's time outlives a restart.
        const marks = head.kind === "save" ? head.meal : head.kind === "change" ? head.change : head;
        marks.faults = (marks.faults ?? 0) + 1;
        marks.faultAt ??= now();
        if (head.kind === "remove" || now() - marks.faultAt < FAULT_DAY_MS) {
          faulted.add(mealOf(head));
          lastFault.set(head, now());
          await keep();
          changed();
          continue;
        }
        result = { kind: "refused", message: head.kind === "save" ? REFUSED_WORDS : CHANGE_REFUSED };
      } else {
        result = answer;
      }
      entries = entries.filter((e) => e !== head);
      // A meal the person has since removed is never said as unsaved: they no longer want it, and its
      // removal is sent next (round one, High 1).
      const removed = entries.some((e) => e.kind === "remove" && e.id === mealOf(head));
      if (removed && result.kind === "refused") result = { kind: "done" };
      if (result.kind === "refused" && head.kind === "save") {
        refused = [...refused, { id: head.meal.id, name: head.meal.body.mealName.slice(0, 200), message: result.message.slice(0, 500), takenAt: head.meal.body.takenAt }];
      }
      if (result.kind === "refused" && head.kind === "change") {
        // Said as "Your change to Oats wasn't saved." on the Food screen.
        const takenAt = head.change.body.takenAt ?? head.change.takenAt;
        refused = [...refused, { id: head.change.body.changeId, name: `Your change to ${head.change.name}`.slice(0, 200), message: result.message.slice(0, 500), ...(takenAt === undefined ? {} : { takenAt }) }];
      }
      if (result.kind === "done") {
        sent += 1;
        if (head.kind !== "remove" && result.meal !== undefined) landed = [...landed, { seq: sent, meal: result.meal }];
        if (head.kind !== "remove" && result.meal === undefined) unseen = [...unseen, sent];
        if (head.kind === "remove") gone = [...gone, { seq: sent, id: head.id }];
      }
      await keep();
      changed();
    }
  }

  /** One run at a time; a send asked for during a run waits for it, and the run goes round again. */
  function send(): Promise<void> {
    if (!started || stopped()) return Promise.resolve();
    if (running !== null) {
      flags.again = true;
      return running;
    }
    running = (async () => {
      try {
        do {
          flags.again = false;
          await drain();
        } while (askedAgain() && !stopped());
      } finally {
        running = null;
      }
    })();
    return running;
  }

  return {
    start: async () => {
      const text = await store.read();
      if (text !== null && text !== "") {
        const file = readOutboxFile(text);
        // A file not all read is kept aside before it is written over.
        if (!file.whole) await store.aside?.(text);
        // Entries made before the file was read go after the ones it held.
        entries = [...file.entries, ...entries];
        refused = [...file.refused, ...refused];
      }
      started = true;
      changed();
      await keep();
    },
    view: () => view,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    add: async (meal) => {
      if (entries.length >= MEAL_OUTBOX_MOST) return false;
      entries = [...entries, { kind: "save", meal: { ...meal, tried: false } }];
      changed();
      await keep();
      void send();
      return true;
    },
    remove: async (id) => {
      const at = entries.findIndex((e) => e.kind === "save" && e.meal.id === id);
      const save = entries[at];
      // Never sent: the server never heard of it. A removal is always kept, whatever the count.
      if (save?.kind === "save" && !save.meal.tried) entries = entries.filter((_, i) => i !== at);
      else entries = [...entries, { kind: "remove", id }];
      // Its changes not yet sent change nothing now.
      entries = entries.filter((e) => e.kind !== "change" || e.change.id !== id || e.change.tried);
      changed();
      await keep();
      void send();
    },
    change: async (change) => {
      if (entries.length >= MEAL_OUTBOX_MOST) return false;
      entries = [...entries, { kind: "change", change: { ...change, tried: false } }];
      changed();
      await keep();
      void send();
      return true;
    },
    send,
    forget: (id) => {
      refused = refused.filter((r) => r.id !== id);
      changed();
      void keep();
    },
    reader: () => {
      const me = Symbol("reader");
      readers.set(me, 0);
      return {
        settle: (upTo) => {
          if (!readers.has(me)) return;
          readers.set(me, Math.max(upTo, readers.get(me) ?? 0));
          letGo();
        },
        leave: () => {
          readers.delete(me);
          letGo();
        },
      };
    },
    stop: () => {
      flags.stopped = true;
      listeners.clear();
    },
  };
}
