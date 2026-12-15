// A workout saves itself (64c). The worst thing it could do to a real person: save one workout's exercises into another
// (Push day ends up holding Pull day), or bring back a workout they deleted. So the first tests load Pull day while Push
// day's change still waits, before and during its save, and delete a workout here and on another device. Then: never a
// second copy of one new workout, never anybody else's account, the waiting list keeping only the newest copy, and the
// rule as a table over every kind of My Workout.
import { readdirSync, readFileSync } from "node:fs";
import { readPhoneLibrary, type PhoneLibraryEntry, type PlannedExercise } from "@app/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { createKeeper, keepNeed, type KeeperParts, type Timers } from "../src/library/keeper";
import { EMPTY, forgetStores, fromSaved, storeFor, type MyWorkout, type MyWorkoutStore } from "../src/library/myWorkout";
import { createSavedStore, toPlanned, type SavedStore, type SavedView } from "../src/library/savedWorkouts";
import { planOf } from "../src/library/workoutSetup";
import type { Answer, Request, Shape } from "../src/session/calls";
import type { TextStore } from "../src/screens/food/outbox";

const PUSH = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const PULL = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const NOW = Date.parse("2026-12-02T10:00:00.000Z");
const CURL: PlannedExercise = { exercise: "barbell_curl", measuredIn: "reps", sets: [{ target: 8, weightGrams: 25_000, restSeconds: 60 }] };
const SQUAT: PlannedExercise = { exercise: "squat", measuredIn: "reps", sets: [{ target: 5, weightGrams: 60_000, restSeconds: 90 }] };
const PLANK: PlannedExercise = { exercise: "plank", measuredIn: "time", sets: [{ target: 45, weightGrams: null, restSeconds: null }] };
const settle = async () => {
  for (let i = 0; i < 30; i += 1) await new Promise((r) => setTimeout(r, 0));
};

const FOLDER = new URL("../../../packages/shared/library/exercises/", import.meta.url);
const library: PhoneLibraryEntry[] =
  readPhoneLibrary({
    fingerprint: "a".repeat(64),
    version: 1,
    list: { exercises: readdirSync(FOLDER).map((name) => ({ ...(JSON.parse(readFileSync(new URL(name, FOLDER), "utf8")) as object), status: "live", met: 3 })), camera: [] },
  })?.exercises ?? [];
const entryOf = (id: string) => library.find((e) => e.id === id) ?? null;

type Held = { name: string; editedAt: string; exercises: PlannedExercise[] };

/** The server's saved workouts for one person, as 61c's routes keep them. */
function account(start: Record<string, Held> = {}, most = 50) {
  const held = new Map<string, Held>(Object.entries(start));
  const puts: { id: string; body: Held }[] = [];
  /** `refuse`: a status every PUT is refused with, as a shape the server does not take would be; 0 for none. */
  const state = { online: true, refuse: 0 };
  const signedIn = <T,>(request: Omit<Request, "token">, shape: Shape<T>): Promise<Answer<T>> => {
    if (!state.online) return Promise.resolve({ kind: "no_answer" });
    const id = request.path.split("/")[4];
    const reply = (status: number, body: unknown): Promise<Answer<T>> => {
      if (status >= 300) return Promise.resolve({ kind: "refused", status, error: "not_found", message: "", retryAfterSeconds: null, robotCheckKey: null, body });
      const parsed = shape.safeParse(body);
      return Promise.resolve(parsed.success ? { kind: "ok", data: parsed.data } : { kind: "no_answer" });
    };
    if (id === undefined) {
      const list = [...held.entries()].map(([key, w]) => ({ id: key, name: w.name, editedAt: w.editedAt, exercises: [...new Set(w.exercises.map((e) => e.exercise))], setsCount: w.exercises.reduce((n, e) => n + e.sets.length, 0) }));
      return reply(200, { savedWorkouts: list, most });
    }
    if (request.method === "PUT") {
      const body = request.body as Held;
      puts.push({ id, body });
      if (state.refuse > 0) return Promise.resolve({ kind: "refused", status: state.refuse, error: "invalid_body", message: "", retryAfterSeconds: null, robotCheckKey: null, body: null });
      const had = held.has(id);
      if (!had && held.size >= most) return Promise.resolve({ kind: "refused", status: 409, error: "saved_workouts_full", message: "", retryAfterSeconds: null, robotCheckKey: null, body: null });
      held.set(id, body);
      return reply(had ? 200 : 201, { id, status: had ? "updated" : "created", editedAt: body.editedAt });
    }
    if (request.method === "DELETE") {
      held.delete(id);
      return reply(204, null);
    }
    const one = held.get(id);
    return one === undefined ? reply(404, null) : reply(200, { id, ...one });
  };
  return { held, puts, state, signedIn };
}

/** A file on the phone; `slow` holds each write until `let()` is called. */
function file(slow = false) {
  let text: string | null = null;
  const held: (() => void)[] = [];
  const store: TextStore = {
    read: () => Promise.resolve(text),
    write: (t) => {
      if (!slow) {
        text = t;
        return Promise.resolve();
      }
      return new Promise<void>((done) => {
        held.push(() => {
          text = t;
          done();
        });
      });
    },
  };
  return { store, let: () => { for (const go of held.splice(0)) go(); } };
}

/** The pause, pressed by hand. */
function handTimers() {
  const pending = new Map<number, () => void>();
  let next = 0;
  const timers: Timers = {
    set: (run) => {
      next += 1;
      pending.set(next, run);
      return next;
    },
    clear: (handle) => {
      pending.delete(handle as number);
    },
  };
  const fire = () => {
    const all = [...pending.values()];
    pending.clear();
    for (const run of all) run();
  };
  return { timers, fire, waiting: () => pending.size };
}

let ids = 0;
function savedStore(owner: string, server: ReturnType<typeof account>, waiting: TextStore = file().store): SavedStore {
  return createSavedStore({
    owner,
    copy: file().store,
    waiting,
    signedIn: server.signedIn,
    newId: () => {
      ids += 1;
      return `${String(ids).padStart(8, "0")}-0000-4000-8000-000000000000`;
    },
    clock: () => NOW + ids,
  });
}

async function myWorkout(owner: string, w: MyWorkout): Promise<MyWorkoutStore> {
  const mine = storeFor(owner, { read: () => Promise.resolve(JSON.stringify({ v: 2, ...w })), write: () => Promise.resolve() });
  await mine.ready;
  return mine;
}

const partsOf = (mine: MyWorkoutStore, saved: SavedStore, libraryReady = true): KeeperParts => ({
  mine,
  saved,
  plannedOf: (w) => toPlanned(w, libraryReady ? entryOf : () => null),
  startOf: (id) => planOf({ id, plan: null }, entryOf(id)),
  libraryReady,
});

const push: Held = { name: "Push day", editedAt: "2026-12-01T10:00:00.000Z", exercises: [CURL] };
const pull: Held = { name: "Pull day", editedAt: "2026-12-01T11:00:00.000Z", exercises: [SQUAT] };

/** Ravi with Push day in My Workout, his list heard from the server; `keeper` sees what the screen would hand it. */
async function raviWithPushDay(waiting: TextStore = file().store) {
  const server = account({ [PUSH]: push, [PULL]: pull });
  const saved = savedStore("ravi", server, waiting);
  await saved.ready;
  await saved.refresh();
  const mine = await myWorkout("ravi", fromSaved(PUSH, push.name, push.exercises, push.editedAt));
  const t = handTimers();
  const keeper = createKeeper("ravi", t.timers);
  const parts = partsOf(mine, saved);
  keeper.see(parts);
  return { server, saved, mine, t, keeper, parts };
}

const lastPut = (server: ReturnType<typeof account>, id: string) => server.puts.filter((p) => p.id === id).at(-1)?.body;

beforeEach(() => {
  forgetStores();
});

describe("the worst thing: one saved workout's exercises never land in another, and a deleted one never comes back", () => {
  it("Push day changed, then Pull day loaded the way My Workout loads it (what waits kept first): Push day has its change, Pull day is untouched", async () => {
    const { server, saved, mine, t, keeper, parts } = await raviWithPushDay();
    mine.add("plank");
    keeper.see(parts);
    expect(t.waiting()).toBe(1);
    expect(keeper.lineFor(parts)).toEqual({ kind: "saving" });
    await keeper.flush();
    mine.load(fromSaved(PULL, pull.name, pull.exercises, pull.editedAt));
    keeper.see(parts);
    await saved.send(true);
    await settle();
    t.fire();
    await settle();
    expect(lastPut(server, PUSH)?.exercises.map((e) => e.exercise)).toEqual(["barbell_curl", "plank"]);
    expect(server.puts.filter((p) => p.id === PULL)).toEqual([]);
    expect(server.held.get(PULL)).toEqual(pull);
    expect(mine.workout().from).toBe(PULL);
    expect(keeper.lineFor(parts)).toEqual({ kind: "saved" });
  });

  it("Pull day loaded straight over Push day's waiting change: when the pause ends, nothing is sent under either id", async () => {
    const { server, saved, mine, t, keeper, parts } = await raviWithPushDay();
    mine.add("plank");
    keeper.see(parts);
    mine.load(fromSaved(PULL, pull.name, pull.exercises, pull.editedAt));
    t.fire();
    await settle();
    await saved.send(true);
    await settle();
    expect(server.puts).toEqual([]);
    expect(mine.workout().from).toBe(PULL);
  });

  it("Pull day loaded while Push day's save is still being written: the save holds Push day's exercises, and My Workout stays Pull day", async () => {
    const slow = file(true);
    const { server, saved, mine, t, keeper, parts } = await raviWithPushDay(slow.store);
    mine.add("plank");
    keeper.see(parts);
    t.fire();
    await settle();
    // The save is on its way into the phone's file; Pull day is loaded meanwhile.
    mine.load(fromSaved(PULL, pull.name, pull.exercises, pull.editedAt));
    slow.let();
    await settle();
    slow.let();
    await saved.send(true);
    slow.let();
    await settle();
    slow.let();
    await settle();
    expect(lastPut(server, PUSH)?.exercises.map((e) => e.exercise)).toEqual(["barbell_curl", "plank"]);
    expect(lastPut(server, PUSH)?.name).toBe("Push day");
    expect(mine.workout().from).toBe(PULL);
    expect(mine.workout().base?.name).toBe("Pull day");
    expect(server.puts.filter((p) => p.id === PULL)).toEqual([]);
  });

  it("deleted on another device: once the server's list is heard without it, My Workout lets go (exercises kept, name gone) and never saves it back", async () => {
    const { server, saved, mine, t, keeper, parts } = await raviWithPushDay();
    server.held.delete(PUSH);
    await saved.refresh();
    keeper.see(parts);
    expect(mine.workout().from).toBeNull();
    expect(mine.workout().name).toBe("");
    expect(mine.workout().items.map((i) => i.id)).toEqual(["barbell_curl"]);
    mine.add("plank");
    keeper.see(parts);
    expect(keeper.lineFor(parts)).toEqual({ kind: "unnamed" });
    t.fire();
    await keeper.flush();
    await saved.send(true);
    await settle();
    expect(server.puts).toEqual([]);
    expect(server.held.has(PUSH)).toBe(false);
  });

  it("deleted here: My Workout forgets it as the bin is pressed, and its next change saves nothing", async () => {
    const { server, saved, mine, t, keeper, parts } = await raviWithPushDay();
    await saved.remove(PUSH);
    mine.forget();
    await settle();
    mine.add("plank");
    keeper.see(parts);
    t.fire();
    await keeper.flush();
    await saved.send(true);
    await settle();
    expect(server.puts).toEqual([]);
    expect(server.held.has(PUSH)).toBe(false);
  });

  it("missing from the phone's copy before the server's list is heard: neither forgotten nor saved under a new id", async () => {
    const server = account({});
    const saved = savedStore("ravi", server);
    await saved.ready;
    const mine = await myWorkout("ravi", fromSaved(PUSH, push.name, push.exercises, push.editedAt));
    const t = handTimers();
    const keeper = createKeeper("ravi", t.timers);
    mine.add("plank");
    const parts = partsOf(mine, saved);
    keeper.see(parts);
    expect(await keeper.flush()).toEqual({ kind: "waiting" });
    await settle();
    expect(mine.workout().from).toBe(PUSH);
    expect(mine.workout().name).toBe("Push day");
    expect(server.puts).toEqual([]);
  });
});

describe("round one H1: a phone that never kept a copy of the list, with no signal", () => {
  it("a new named workout is kept on the phone by itself, not left saying Saving, and reaches the account once there is signal", async () => {
    const server = account({});
    server.state.online = false;
    const saved = savedStore("ravi", server);
    await saved.ready;
    await saved.refresh();
    expect(saved.view().heard).toBe(false);
    const mine = await myWorkout("ravi", { ...EMPTY, name: "Legs", items: [{ id: "squat", plan: null }] });
    const t = handTimers();
    const keeper = createKeeper("ravi", t.timers);
    const parts = partsOf(mine, saved);
    keeper.see(parts);
    expect(t.waiting()).toBe(1);
    expect(await keeper.flush()).toEqual({ kind: "saved" });
    expect(saved.view().list.map((e) => [e.name, e.onPhone])).toEqual([["Legs", true]]);
    server.state.online = true;
    await saved.send(true);
    await settle();
    expect([...server.held.values()].map((w) => w.name)).toEqual(["Legs"]);
    expect(mine.workout().from).toBe(server.puts[0]?.id);
  });
});

describe("one new workout is never saved twice", () => {
  it("Create workout, then quick changes and two flushes at once: one id, and every later change saves over it", async () => {
    const server = account({});
    const saved = savedStore("ravi", server);
    await saved.ready;
    await saved.refresh();
    const mine = await myWorkout("ravi", { ...EMPTY, name: "Legs" });
    const t = handTimers();
    const keeper = createKeeper("ravi", t.timers);
    const parts = partsOf(mine, saved);
    keeper.see(parts);
    expect(keeper.lineFor(parts)).toEqual({ kind: "none" });
    mine.add("squat");
    keeper.see(parts);
    mine.add("plank");
    keeper.see(parts);
    expect(t.waiting()).toBe(1);
    await Promise.all([keeper.flush(), keeper.flush()]);
    t.fire();
    mine.rename("Legs B");
    keeper.see(parts);
    await keeper.flush();
    await saved.send(true);
    await settle();
    expect(new Set(server.puts.map((p) => p.id)).size).toBe(1);
    expect([...server.held.values()].map((w) => [w.name, w.exercises.map((e) => e.exercise)])).toEqual([["Legs B", ["squat", "plank"]]]);
    expect(mine.workout().from).toBe(server.puts[0]?.id);
    expect(keeper.lineFor(parts)).toEqual({ kind: "saved" });
  });

  it("before the Library is read, nothing is saved: every exercise would read as gone", async () => {
    const server = account({});
    const saved = savedStore("ravi", server);
    const mine = await myWorkout("ravi", { ...EMPTY, name: "Legs", items: [{ id: "squat", plan: null }] });
    const t = handTimers();
    const keeper = createKeeper("ravi", t.timers);
    // The Library not read yet: every exercise would read as gone.
    keeper.see(partsOf(mine, saved, false));
    await keeper.flush();
    await saved.ready;
    await settle();
    expect(server.puts).toEqual([]);
    expect(saved.view().list).toEqual([]);
  });
});

describe("past the most a person may keep", () => {
  it("another device filled the list since this phone read it: the new one is refused once, keeps its name, says the list is full once, and saves itself once there is room", async () => {
    const server = account({ [PUSH]: push }, 2);
    const saved = savedStore("ravi", server);
    await saved.ready;
    await saved.refresh();
    // The second, saved on another phone after this one read the list.
    server.held.set(PULL, pull);
    const mine = await myWorkout("ravi", { ...EMPTY, name: "Legs", items: [{ id: "squat", plan: null }] });
    const t = handTimers();
    const keeper = createKeeper("ravi", t.timers);
    const parts = partsOf(mine, saved);
    keeper.see(parts);
    await keeper.flush();
    await saved.send(true);
    await settle();
    keeper.see(parts);
    await settle();
    keeper.see(parts);
    t.fire();
    await settle();
    await saved.send(true);
    await settle();
    expect(server.puts).toHaveLength(1);
    expect(mine.workout().name).toBe("Legs");
    expect(mine.workout().from).toBeNull();
    expect(keeper.lineFor(parts)).toEqual({ kind: "full", most: 2, kept: 2 });
    // Said once, under Start workout: the refused row of the same save is gone.
    expect(saved.view().refused).toEqual([]);

    await saved.remove(PULL);
    await saved.send(true);
    await settle();
    keeper.see(parts);
    expect(keeper.lineFor(parts)).toEqual({ kind: "saving" });
    t.fire();
    await settle();
    await saved.send(true);
    await settle();
    expect(server.puts).toHaveLength(2);
    expect([...server.held.values()].map((w) => w.name).sort()).toEqual(["Legs", "Push day"]);
    expect(mine.workout().from).toBe(server.puts[1]?.id);
    keeper.see(parts);
    expect(keeper.lineFor(parts)).toEqual({ kind: "saved" });
  });
});

describe("round one L2: a change the server refuses to one it still holds", () => {
  it("is sent once, not again after every pause; the line says so with Try again, which sends it once more", async () => {
    const { server, saved, mine, t, keeper, parts } = await raviWithPushDay();
    server.state.refuse = 400;
    mine.rename("Push day B");
    keeper.see(parts);
    await keeper.flush();
    await saved.send(true);
    await settle();
    expect(server.puts).toHaveLength(1);
    for (let round = 0; round < 3; round += 1) {
      keeper.see(parts);
      t.fire();
      await settle();
      await saved.send(true);
      await settle();
    }
    expect(server.puts).toHaveLength(1);
    expect(t.waiting()).toBe(0);
    expect(keeper.lineFor(parts)).toEqual({ kind: "lost" });
    expect(saved.view().refused).toEqual([]);
    expect(mine.workout().from).toBe(PUSH);

    server.state.refuse = 0;
    expect(await keeper.retry()).toEqual({ kind: "saved" });
    await saved.send(true);
    await settle();
    expect(server.puts).toHaveLength(2);
    expect(server.held.get(PUSH)?.name).toBe("Push day B");
    expect(server.held.size).toBe(2);
  });
});

describe("whose account", () => {
  it("Ravi's change, waiting for its pause, never goes through Sita's saved workouts", async () => {
    const server = account({});
    const sitas = savedStore("sita", server);
    await sitas.ready;
    await sitas.refresh();
    const ravis = await myWorkout("ravi", { ...EMPTY, name: "Ravi's legs", items: [{ id: "squat", plan: null }] });
    const t = handTimers();
    const keeper = createKeeper("ravi", t.timers);
    const crossed = partsOf(ravis, sitas);
    keeper.see(crossed);
    expect(t.waiting()).toBe(0);
    expect(keeper.lineFor(crossed)).toEqual({ kind: "none" });
    await keeper.flush();
    await sitas.send(true);
    await settle();
    expect(server.puts).toEqual([]);
    expect(sitas.view().list).toEqual([]);
  });
});

describe("the waiting list keeps only the newest copy of a saved workout", () => {
  it("with no signal, ten changes leave one save waiting, the newest; with signal it is the one sent", async () => {
    const { server, saved, mine, keeper, parts } = await raviWithPushDay();
    server.state.online = false;
    for (let reps = 1; reps <= 10; reps += 1) {
      mine.plan("barbell_curl", { measuredIn: "reps", sets: [{ target: reps, weightGrams: 25_000, restSeconds: 60 }] });
      keeper.see(parts);
      await keeper.flush();
    }
    await settle();
    expect(saved.view().list.find((e) => e.id === PUSH)?.onPhone).toBe(true);
    expect(keeper.lineFor(parts)).toEqual({ kind: "saved" });
    server.state.online = true;
    await saved.send(true);
    await settle();
    expect(server.puts).toHaveLength(1);
    expect(lastPut(server, PUSH)?.exercises[0]?.sets[0]?.target).toBe(10);
  });

  it("a newer change made while the one before is being sent: only the newer one waits in the file, and it is sent after", async () => {
    const server = account({ [PUSH]: push });
    const waitingFile = file();
    let answer: (() => void) | null = null;
    const slowServer = {
      ...server,
      signedIn: <T,>(request: Omit<Request, "token">, shape: Shape<T>): Promise<Answer<T>> =>
        request.method === "PUT" && answer === null
          ? new Promise((done) => {
              answer = () => {
                void server.signedIn(request, shape).then(done);
              };
            })
          : server.signedIn(request, shape),
    };
    const saved = savedStore("ravi", slowServer, waitingFile.store);
    await saved.ready;
    await saved.save({ savedId: PUSH, name: "Push day", exercises: [CURL, SQUAT] });
    await settle();
    expect(answer).not.toBeNull();
    await saved.save({ savedId: PUSH, name: "Push day", exercises: [CURL, SQUAT, PLANK] });
    // A phone closed now sends only the newest.
    const inFile = JSON.parse((await waitingFile.store.read()) ?? "{}") as { waiting: { exercises: unknown[] }[] };
    expect(inFile.waiting.map((c) => c.exercises.length)).toEqual([3]);
    const go = answer as (() => void) | null;
    go?.();
    await saved.send(true);
    await settle();
    expect(server.puts.map((p) => p.body.exercises.length)).toEqual([2, 3]);
    expect(server.held.get(PUSH)?.exercises).toHaveLength(3);
  });
});

describe("the rule, over every kind of My Workout", () => {
  const known = (over: Partial<SavedView> = {}): SavedView => ({ list: [], most: 50, exercisesMost: 0, known: true, heard: true, refused: [], held: false, ...over });
  const pushShown = { id: PUSH, name: "Push day", editedAt: push.editedAt, exercises: ["barbell_curl"], setsCount: 1, whole: [CURL], onPhone: false };
  const pushed = fromSaved(PUSH, push.name, push.exercises, push.editedAt);
  const named = (items: MyWorkout["items"], name = "Legs"): MyWorkout => ({ ...EMPTY, name, items });
  const startOf = (id: string) => planOf({ id, plan: null }, entryOf(id));
  /** `sets`: as many sets as My Workout would save, where the Library's few exercises cannot reach it. */
  const need = (w: MyWorkout, view: SavedView, libraryReady = true, sets?: number) => {
    const planned = toPlanned(w, libraryReady ? entryOf : () => null);
    return keepNeed({ workout: w, planned: sets === undefined ? planned : { ...planned, sets }, startOf, libraryReady, view });
  };
  const many = Array.from({ length: 50 }, (_, i) => ({ ...pushShown, id: `${String(i).padStart(8, "0")}-0000-4000-8000-000000000000` }));

  it.each<[string, MyWorkout, SavedView, boolean, string, boolean, boolean, number?]>([
    ["empty", EMPTY, known(), true, "none", false, false],
    ["named, no exercises yet", named([]), known(), true, "none", false, false],
    ["exercises, no name", named([{ id: "squat", plan: null }], ""), known(), true, "unnamed", false, false],
    ["a name of spaces", named([{ id: "squat", plan: null }], "   "), known(), true, "unnamed", false, false],
    ["a new one, no copy of the list kept and the server not heard (round one H1)", named([{ id: "squat", plan: null }]), known({ known: false, heard: false }), true, "saving", true, false],
    ["the Library not read yet", named([{ id: "squat", plan: null }]), known(), false, "none", false, false],
    ["every exercise gone from the Library", named([{ id: "gone_exercise", plan: null }]), known(), true, "none", false, false],
    ["a new one", named([{ id: "squat", plan: null }]), known(), true, "saving", true, false],
    ["a new one at 50 saved workouts", named([{ id: "squat", plan: null }]), known({ list: many }), true, "full", false, false],
    ["200 sets, as many as a saved workout holds", named([{ id: "squat", plan: null }]), known(), true, "saving", true, false, 200],
    ["201 sets, more than a saved workout holds", named([{ id: "squat", plan: null }]), known(), true, "tooMany", false, false, 201],
    ["exactly as saved", pushed, known({ list: [pushShown] }), true, "saved", false, false],
    ["changed since it was saved", { ...pushed, name: "Push day B" }, known({ list: [pushShown] }), true, "saving", true, false],
    ["changed, at 50 saved workouts (it is one of them)", { ...pushed, name: "Push day B" }, known({ list: [pushShown, ...many.slice(1)] }), true, "saving", true, false],
    ["deleted, the server's list heard", { ...pushed, name: "Push day B" }, known(), true, "none", false, true],
    ["missing from the phone's copy, the server not heard yet", { ...pushed, name: "Push day B" }, known({ heard: false }), true, "waiting", false, false],
  ])("%s", (_, w, view, libraryReady, line, save, gone, sets) => {
    const got = need(w, view, libraryReady, sets);
    expect([got.line.kind, got.save, got.gone, got.refused]).toEqual([line, save, gone, null]);
  });

  const refusal = { id: "11111111-0000-4000-8000-000000000000", savedId: PUSH, name: "Push day B", message: "You have 50 saved workouts, the most you can keep." };

  it("a new one's save refused by the server: it lets go of the saved workout it never became, and is neither saved nor forgotten", () => {
    const got = need({ ...pushed, name: "Push day B" }, known({ refused: [refusal] }));
    expect([got.line.kind, got.save, got.gone, got.refused]).toEqual(["lost", false, false, "new"]);
  });

  it("a change refused to one still saved (round one L2): not sent again, and still the same saved workout", () => {
    const got = need({ ...pushed, name: "Push day B" }, known({ list: [pushShown], refused: [refusal] }));
    expect([got.line.kind, got.save, got.gone, got.refused]).toEqual(["lost", false, false, "change"]);
  });
  describe("the free plan's 2 saved workouts of 5 exercises (21e-iv-b; Kd, rulings/2026-12-14-21e-iv-b.md)", () => {
    // What the server says of a free person's list, of a payer's, and from a server before 21e-iv-b (not known).
    const free = (over: Partial<SavedView> = {}) => known({ most: 2, exercisesMost: 5, ...over });
    const pro = (over: Partial<SavedView> = {}) => known({ most: 50, exercisesMost: 50, ...over });
    const ids = library.map((e) => e.id);
    const items = (n: number, from = 0) => ids.slice(from, from + n).map((id) => ({ id, plan: null }));
    const exercisesOf = (n: number, from = 0) => toPlanned(named(items(n, from)), entryOf).exercises;
    const LONG = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    /** A saved workout of `n` exercises, saved while the person paid. */
    const longShown = (n: number) => ({ id: LONG, name: "Long day", editedAt: push.editedAt, exercises: ids.slice(0, n), setsCount: n, whole: exercisesOf(n), onPhone: false });
    const longMine = (n: number) => fromSaved(LONG, "Long day", exercisesOf(n), push.editedAt);
    const two = many.slice(0, 2);

    it("the Library holds enough exercises for these cases", () => {
      expect(ids.length).toBeGreaterThanOrEqual(9);
    });

    it.each<[string, MyWorkout, SavedView, string, boolean]>([
      // The worst thing first: a person who pays is never stopped short of 50 of 50.
      ["KWAZO Pro: a new one of 9 exercises, with 2 saved", named(items(9)), pro({ list: two }), "saving", true],
      ["the plan not known (an older server): a new one of 9 is left to the server", named(items(9)), known({ exercisesMost: 0 }), "saving", true],
      ["free: a new one of 5", named(items(5)), free(), "saving", true],
      ["free: a new one of 6", named(items(6)), free(), "tooLong", false],
      ["free: a new one of 5 with 2 saved", named(items(5)), free({ list: two }), "full", false],
      ["free: a new one of 6 with 2 saved is told it is full first, as the server tells it (round one L2)", named(items(6)), free({ list: two }), "full", false],
      ["free: one of 8 saved while paying, as it was", longMine(8), free({ list: [longShown(8)] }), "saved", false],
      ["free: one of 8 saved while paying, renamed, still 8", { ...longMine(8), name: "Long day B" }, free({ list: [longShown(8)] }), "saving", true],
      ["free: one of 8 saved while paying, made 6", { ...longMine(8), items: items(6) }, free({ list: [longShown(8)] }), "saving", true],
      ["free: one of 8 saved while paying, made 9", { ...longMine(8), items: items(9) }, free({ list: [longShown(8)] }), "tooLong", false],
      ["free: one of 8 saved while paying, with 3 kept: a change is still saved", { ...longMine(8), name: "Long day B" }, free({ list: [longShown(8), ...two] }), "saving", true],
    ])("%s", (_, w, view, line, save) => {
      const got = need(w, view);
      expect([got.line.kind, got.save]).toEqual([line, save]);
    });

    it("a full list says how many the person keeps: 3 kept of the free plan's 2", () => {
      const got = need(named(items(1)), free({ list: [longShown(8), ...two] }));
      expect(got.line).toEqual({ kind: "full", most: 2, kept: 3 });
    });

    it("too long says the plan's limit and the workout's count", () => {
      expect(need(named(items(7)), free()).line).toEqual({ kind: "tooLong", most: 5, count: 7 });
    });
  });
});
