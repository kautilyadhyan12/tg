// A person's own numbers for each exercise (ROADMAP Stage 5 63g): the rules as tables over the Library's real files, and the
// store that keeps a change on the phone, then on the account. The worst thing this job could do to a real person is start
// a set on somebody else's numbers or on another exercise's: the first block. The server's half (a stranger never reads or
// changes them) is apps/api/test/training.ownSets.routes.test.ts; the page's, library.test.tsx.
import type { OwnSetsEntry, PhoneLibraryEntry } from "@app/shared";
import { describe, expect, it } from "vitest";
import { added, EMPTY, planned, type Plan } from "../src/library/myWorkout";
import { createOwnSetsStore, keptFrom, numbersOf, ownPlanOf, OWN_SETS_PATH, ownSetsPath, samePlan, shownOwn, type OwnSetsStore } from "../src/library/ownSets";
import { oneExercise, startPlan } from "../src/library/workoutSetup";
import { factWords, targetLine } from "../src/library/words";
import type { Answer, Request, Shape } from "../src/session/calls";
import type { TextStore } from "../src/screens/food/outbox";
import { realLibrary } from "./realLibrary";

const LIBRARY = realLibrary();
const NO_CAMERA = () => false;
const entryOf = (id: string): PhoneLibraryEntry => {
  const e = LIBRARY.find((x) => x.id === id);
  if (e === undefined) throw new Error(`no ${id} in the Library`);
  return e;
};
const NOW = Date.parse("2026-12-02T10:00:00.000Z");
const at = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString();

const FOUR_BY_EIGHT: Plan = { measuredIn: "reps", sets: [8, 8, 8, 6].map((target) => ({ target, weightGrams: 20_000, restSeconds: 90 })) };
const TWO_BY_45: Plan = { measuredIn: "time", sets: [45, 45].map((target) => ({ target, weightGrams: null, restSeconds: 30 })) };
const own = (exercise: string, plan: Plan | null, editedAt = at(-10)): OwnSetsEntry => ({ exercise, editedAt, plan: plan === null ? null : { measuredIn: plan.measuredIn, sets: [...plan.sets] } });
/** Numbers in an exercise's own unit: 4 × 8 for reps, 2 × 45 s for time. */
const fitting = (e: PhoneLibraryEntry): Plan => (e.set.measuredIn === "time" ? TWO_BY_45 : FOUR_BY_EIGHT);

describe("the worst thing: a set started on somebody else's numbers, or on another exercise's", () => {
  it("every exercise starts on its own numbers only: another exercise's are never used, for every pair in the Library", () => {
    expect(LIBRARY.length).toBeGreaterThan(1);
    for (const entry of LIBRARY) {
      for (const other of LIBRARY) {
        if (other.id === entry.id) continue;
        const theirs = own(other.id, fitting(entry));
        expect(ownPlanOf(entry, theirs), `${entry.id} given ${other.id}'s`).toBeNull();
        expect(numbersOf(entry, theirs)).toEqual(startPlan(entry));
        expect(oneExercise(entry, NO_CAMERA, numbersOf(entry, theirs))?.exercises[0]?.sets).toEqual(startPlan(entry)?.sets.slice(0, 10));
      }
      // Its own are used, and Start does exactly them.
      const mine = own(entry.id, fitting(entry));
      expect(numbersOf(entry, mine)).toEqual(fitting(entry));
      expect(oneExercise(entry, NO_CAMERA, numbersOf(entry, mine))?.exercises[0]?.sets).toEqual(fitting(entry).sets);
    }
  });

  it("the store keeps each person's numbers in their own file, and a store with another person's file never shows them", async () => {
    const d = disk();
    const s = server(() => "none");
    const mine = createOwnSetsStore({ file: d.file("own-sets-me.json"), signedIn: s.signedIn, clock: () => NOW });
    await mine.set("squat", FOUR_BY_EIGHT);
    const theirs = createOwnSetsStore({ file: d.file("own-sets-them.json"), signedIn: s.signedIn, clock: () => NOW });
    await theirs.ready;
    expect(theirs.view().byExercise.size).toBe(0);
    expect(numbersOf(entryOf("squat"), theirs.view().byExercise.get("squat"))).toEqual(startPlan(entryOf("squat")));
    expect(mine.view().byExercise.get("squat")?.plan).toEqual(FOUR_BY_EIGHT);
  });
});

describe("a time exercise never gets reps, and a reps exercise never time", () => {
  it("numbers in the other unit are set aside for every exercise: the Library's stand", () => {
    for (const entry of LIBRARY) {
      const wrong: Plan = entry.set.measuredIn === "time" ? FOUR_BY_EIGHT : TWO_BY_45;
      expect(ownPlanOf(entry, own(entry.id, wrong)), entry.id).toBeNull();
      expect(numbersOf(entry, own(entry.id, wrong))).toEqual(startPlan(entry));
      expect(numbersOf(entry, own(entry.id, wrong))?.measuredIn).toBe(entry.set.measuredIn === "time" ? "time" : "reps");
    }
  });

  it("an exercise the Library starts measuring in time keeps no reps the person set before", () => {
    const squat = entryOf("squat");
    const timed: PhoneLibraryEntry = { ...squat, set: { ...squat.set, measuredIn: "time", start: { sets: 3, seconds: 30 } } };
    expect(numbersOf(timed, own("squat", FOUR_BY_EIGHT))).toEqual(startPlan(timed));
    expect(oneExercise(timed, NO_CAMERA, numbersOf(timed, own("squat", FOUR_BY_EIGHT)))?.exercises[0]?.measuredIn).toBe("time");
  });
});

describe("the Library's numbers until the person sets their own", () => {
  it("nothing kept, back to the Library's, or a phone that never heard: every exercise starts on the Library's numbers", () => {
    for (const entry of LIBRARY) {
      expect(numbersOf(entry, undefined)).toEqual(startPlan(entry));
      expect(numbersOf(entry, own(entry.id, null))).toEqual(startPlan(entry));
    }
  });

  it("an old phone with no file starts every exercise on the Library's numbers, not yet known to be the account's", async () => {
    const d = disk();
    const off = server(() => "none");
    const store = createOwnSetsStore({ file: d.file("own-sets-me.json"), signedIn: off.signedIn, clock: () => NOW });
    await store.ready;
    await store.refresh();
    expect(store.view().known).toBe(false);
    for (const entry of LIBRARY) expect(numbersOf(entry, store.view().byExercise.get(entry.id))).toEqual(startPlan(entry));
    store.stop();
    // The account's list heard once: known, and still known on a later day with no signal.
    const on = server(() => ({ status: 200, body: { ownSets: [] } }));
    const heard = createOwnSetsStore({ file: d.file("own-sets-me.json"), signedIn: on.signedIn, clock: () => NOW });
    await heard.refresh();
    expect(heard.view().known).toBe(true);
    heard.stop();
    const later = createOwnSetsStore({ file: d.file("own-sets-me.json"), signedIn: off.signedIn, clock: () => NOW });
    await later.ready;
    expect(later.view().known).toBe(true);
  });

  it("a box closing keeps nothing where nothing changed, the Library's where it is back on them, else the numbers", () => {
    const squat = entryOf("squat");
    const start = startPlan(squat);
    if (start === null) throw new Error("squat has numbers");
    expect(keptFrom(squat, start, start)).toEqual({ keep: false });
    expect(keptFrom(squat, FOUR_BY_EIGHT, FOUR_BY_EIGHT)).toEqual({ keep: false });
    expect(keptFrom(squat, start, FOUR_BY_EIGHT)).toEqual({ keep: true, plan: FOUR_BY_EIGHT });
    // Changed, then changed back to the Library's: the Library's again, so their later numbers follow.
    expect(keptFrom(squat, FOUR_BY_EIGHT, start)).toEqual({ keep: true, plan: null });
    // Own numbers held that are the Library's (the Library's suggestion changed to match them): opened and closed with no
    // change, they go, so the exercise follows the Library from then on. Without own numbers held, nothing is sent.
    expect(keptFrom(squat, start, start, true)).toEqual({ keep: true, plan: null });
    expect(keptFrom(squat, FOUR_BY_EIGHT, FOUR_BY_EIGHT, true)).toEqual({ keep: false });
    expect(samePlan(start, { ...start, sets: start.sets.map((s, i) => (i === 2 ? { ...s, restSeconds: 75 } : s)) })).toBe(false);
  });
});

describe("Add to workout and the card's plus copy the numbers; a workout changes only itself", () => {
  it("added on the person's numbers, and changing them on the page later leaves the workout as it was", async () => {
    const squat = entryOf("squat");
    const store = makeStore(disk(), server((r) => keptReply(r)));
    await store.set("squat", FOUR_BY_EIGHT);
    const w = added(EMPTY, "squat", numbersOf(squat, store.view().byExercise.get("squat")));
    expect(w.items).toEqual([{ id: "squat", plan: FOUR_BY_EIGHT }]);
    // Changed on the page after: the page says 2 × 5, the workout still 4 × 8.
    const twoByFive: Plan = { measuredIn: "reps", sets: [5, 5].map((target) => ({ target, weightGrams: null, restSeconds: 60 })) };
    await store.set("squat", twoByFive);
    expect(numbersOf(squat, store.view().byExercise.get("squat"))).toEqual(twoByFive);
    expect(w.items[0]?.plan).toEqual(FOUR_BY_EIGHT);
    // Back on the Library's on the page: the workout still 4 × 8.
    await store.set("squat", null);
    expect(numbersOf(squat, store.view().byExercise.get("squat"))).toEqual(startPlan(squat));
    expect(w.items[0]?.plan).toEqual(FOUR_BY_EIGHT);
    // With no numbers of their own, on the Library's.
    expect(added(EMPTY, "plank").items).toEqual([{ id: "plank", plan: null }]);
  });

  it("a change inside the workout never reaches the page's numbers, nor the account", async () => {
    const squat = entryOf("squat");
    const d = disk();
    const s = server((r) => keptReply(r));
    const store = makeStore(d, s);
    await store.set("squat", FOUR_BY_EIGHT);
    await settle();
    const w = planned(added(EMPTY, "squat", numbersOf(squat, store.view().byExercise.get("squat"))), "squat", {
      measuredIn: "reps",
      sets: [{ target: 3, weightGrams: null, restSeconds: null }],
    });
    expect(w.items[0]?.plan?.sets).toHaveLength(1);
    expect(store.view().byExercise.get("squat")?.plan).toEqual(FOUR_BY_EIGHT);
    expect(kept(d)?.heard.map((h) => h.plan)).toEqual([FOUR_BY_EIGHT]);
    expect(s.asked.filter((a) => a.method === "PUT")).toHaveLength(1);
  });
});

describe("the words say the numbers the exercise starts on", () => {
  it("the Library's, then the person's own: the same sets and reps, a range where they differ, time in time", () => {
    const squat = entryOf("squat");
    const plank = entryOf("plank");
    expect(targetLine(squat)).toBe("3 × 12 reps");
    expect(targetLine(squat, true, FOUR_BY_EIGHT)).toBe("4 × 6–8 reps");
    expect(targetLine(squat, false, FOUR_BY_EIGHT)).toBe("4 sets of 6–8 reps");
    expect(targetLine(squat, true, { measuredIn: "reps", sets: [{ target: 1 }] })).toBe("1 × 1 rep");
    expect(targetLine(squat, false, { measuredIn: "reps", sets: [{ target: 10 }] })).toBe("1 set of 10 reps");
    expect(targetLine(plank, true, TWO_BY_45)).toBe("2 × 45 s");
    expect(targetLine(plank, true, { measuredIn: "time", sets: [{ target: 60 }, { target: 90 }] })).toBe("2 × 1 min–90 s");
  });

  it("the facts strip's short words shorten every unit of a range, and drop rep as well as reps", () => {
    const squat = entryOf("squat");
    const plank = entryOf("plank");
    const short = (entry: PhoneLibraryEntry, plan: Parameters<typeof targetLine>[2]) => factWords(targetLine(entry, true, plan) ?? "");
    expect(short(plank, { measuredIn: "time", sets: [{ target: 45 }, { target: 50 }] })).toBe("2×45s–50s");
    expect(short(plank, { measuredIn: "time", sets: [{ target: 60 }, { target: 120 }] })).toBe("2×1m–2m");
    expect(short(plank, { measuredIn: "time", sets: [{ target: 60 }, { target: 90 }] })).toBe("2×1m–90s");
    expect(short(squat, { measuredIn: "reps", sets: [{ target: 1 }] })).toBe("1×1");
    expect(short(squat, FOUR_BY_EIGHT)).toBe("4×6–8");
    // The Library's own numbers read as they did before.
    for (const entry of LIBRARY) {
      const target = targetLine(entry);
      if (target === null) continue;
      expect(factWords(target), entry.id).toBe(target.replace(" × ", "×").replace(" reps", "").replace(" s", "s").replace(" min", "m"));
    }
  });
});

describe("what the person sees: the account's numbers, with each change still on the phone over them", () => {
  it("a change waiting is shown, unless the account already holds a newer one from another phone", () => {
    const heard = [own("squat", FOUR_BY_EIGHT, at(-5)), own("plank", TWO_BY_45, at(-5))];
    const shown = shownOwn(heard, [own("squat", null, at(-1)), own("plank", null, at(-9))]);
    expect(shown.get("squat")).toMatchObject({ plan: null, onPhone: true });
    expect(shown.get("plank")).toMatchObject({ plan: TWO_BY_45, onPhone: false });
  });
});

// ---- The store, against a server made here ----

const settle = async () => {
  for (let i = 0; i < 20; i += 1) await new Promise((r) => setTimeout(r, 0));
};

function disk() {
  const files = new Map<string, string>();
  const file = (name: string): TextStore => ({
    read: () => Promise.resolve(files.get(name) ?? null),
    write: (text) => {
      files.set(name, text);
      return Promise.resolve();
    },
  });
  return { files, file };
}

type Reply = { status: number; body?: unknown } | "none";
type Asked = { method: string; path: string; body: unknown };

function server(answer: (r: Asked) => Reply) {
  const asked: Asked[] = [];
  const signedIn = <T,>(request: Omit<Request, "token">, shape: Shape<T>): Promise<Answer<T>> => {
    const r = { method: request.method, path: request.path, body: request.body };
    asked.push(r);
    const reply = answer(r);
    if (reply === "none") return Promise.resolve({ kind: "no_answer" });
    if (reply.status < 300) {
      const parsed = shape.safeParse(reply.body);
      return Promise.resolve(parsed.success ? { kind: "ok", data: parsed.data } : { kind: "no_answer" });
    }
    const body = (reply.body ?? {}) as { error?: string; message?: string };
    return Promise.resolve({ kind: "refused", status: reply.status, error: body.error ?? "error", message: body.message ?? "", retryAfterSeconds: null, robotCheckKey: null, body: reply.body });
  };
  return { asked, signedIn };
}

const keptReply = (r: Asked, status: "created" | "updated" = "created"): Reply => ({
  status: status === "created" ? 201 : 200,
  body: { exercise: r.path.split("/").pop(), status, editedAt: (r.body as { editedAt: string }).editedAt },
});
const kept = (d: ReturnType<typeof disk>) => JSON.parse(d.files.get("own-sets-me.json") ?? "null") as { heard: OwnSetsEntry[]; waiting: OwnSetsEntry[] } | null;

function makeStore(d: ReturnType<typeof disk>, s: ReturnType<typeof server>, clock = () => NOW): OwnSetsStore {
  return createOwnSetsStore({ file: d.file("own-sets-me.json"), signedIn: s.signedIn, clock });
}

describe("the store: kept on the phone first, then on the account", () => {
  it("a change is in the file before it is sent, sent to its own exercise, and once the server has it nothing waits", async () => {
    const d = disk();
    let fileWhenAsked: string | undefined;
    const s = server((r) => {
      fileWhenAsked = d.files.get("own-sets-me.json");
      return keptReply(r);
    });
    const store = makeStore(d, s);
    await store.set("squat", FOUR_BY_EIGHT);
    await settle();
    expect(JSON.parse(fileWhenAsked ?? "null")).toMatchObject({ waiting: [{ exercise: "squat", plan: FOUR_BY_EIGHT }] });
    expect(s.asked).toEqual([{ method: "PUT", path: ownSetsPath("squat"), body: { editedAt: new Date(NOW).toISOString(), plan: FOUR_BY_EIGHT } }]);
    expect(kept(d)).toEqual({ v: 1, listed: false, heard: [own("squat", FOUR_BY_EIGHT, new Date(NOW).toISOString())], waiting: [] });
    expect(store.view().byExercise.get("squat")).toMatchObject({ plan: FOUR_BY_EIGHT, onPhone: false });
  });

  it("with no signal it waits on the phone, shown as set; the app opened again with signal sends it", async () => {
    const d = disk();
    const off = server(() => "none");
    const first = makeStore(d, off);
    await first.set("plank", TWO_BY_45);
    await settle();
    expect(first.view().byExercise.get("plank")).toMatchObject({ plan: TWO_BY_45, onPhone: true });
    first.stop();

    const on = server((r) => keptReply(r));
    const again = makeStore(d, on);
    await again.ready;
    expect(again.view().byExercise.get("plank")).toMatchObject({ plan: TWO_BY_45, onPhone: true });
    await again.send(true);
    expect(on.asked.map((a) => a.path)).toEqual([ownSetsPath("plank")]);
    expect(again.view().byExercise.get("plank")).toMatchObject({ onPhone: false });
    expect(kept(d)?.waiting).toEqual([]);
  });

  it("after no answer it waits 15 s before the next try unless asked now", async () => {
    const d = disk();
    let now = NOW;
    const s = server(() => "none");
    const store = makeStore(d, s, () => now);
    await store.set("squat", FOUR_BY_EIGHT);
    await settle();
    expect(s.asked).toHaveLength(1);
    now += 10_000;
    await store.send();
    expect(s.asked).toHaveLength(1);
    now += 6_000;
    await store.send();
    expect(s.asked).toHaveLength(2);
    await store.send(true);
    expect(s.asked).toHaveLength(3);
  });

  it("only the newest change of an exercise waits: three changes with no signal send one", async () => {
    const d = disk();
    let now = NOW;
    let signal = false;
    const s = server((r) => (signal ? keptReply(r) : "none"));
    const store = makeStore(d, s, () => now);
    await store.set("squat", FOUR_BY_EIGHT);
    now += 1000;
    await store.set("squat", null);
    now += 1000;
    await store.set("squat", { measuredIn: "reps", sets: [{ target: 5, weightGrams: null, restSeconds: 60 }] });
    await settle();
    expect(kept(d)?.waiting).toHaveLength(1);
    signal = true;
    s.asked.length = 0;
    await store.send(true);
    expect(s.asked.map((a) => (a.body as { plan: Plan | null }).plan?.sets.length)).toEqual([1]);
  });

  it("the account holds a newer change from another phone: this one is set aside and the list read again", async () => {
    const d = disk();
    const theirs = own("squat", FOUR_BY_EIGHT, at(30));
    const s = server((r) =>
      r.method === "PUT" ? { status: 200, body: { exercise: "squat", status: "unchanged", editedAt: theirs.editedAt } } : { status: 200, body: { ownSets: [theirs] } },
    );
    const store = makeStore(d, s);
    await store.set("squat", null);
    await settle();
    expect(s.asked.map((a) => `${a.method} ${a.path}`)).toEqual([`PUT ${ownSetsPath("squat")}`, `GET ${OWN_SETS_PATH}`]);
    expect(store.view().byExercise.get("squat")).toMatchObject({ plan: FOUR_BY_EIGHT, editedAt: theirs.editedAt, onPhone: false });
  });

  it("a phone whose clock runs fast: stamped again with the server's time and sent once more at once", async () => {
    const d = disk();
    const serverTime = at(-20);
    const s = server((r) => {
      const sentAt = (r.body as { editedAt: string }).editedAt;
      return Date.parse(sentAt) > Date.parse(serverTime) + 5 * 60_000 ? { status: 400, body: { error: "edited_ahead", serverTime } } : keptReply(r);
    });
    const store = makeStore(d, s);
    await store.set("squat", FOUR_BY_EIGHT);
    await settle();
    expect(s.asked.map((a) => (a.body as { editedAt: string }).editedAt)).toEqual([new Date(NOW).toISOString(), serverTime]);
    expect(store.view().byExercise.get("squat")).toMatchObject({ editedAt: serverTime, onPhone: false });
  });

  it("a change the server will never take (a broken phone's) is dropped: the account's numbers stand", async () => {
    const d = disk();
    const s = server(() => ({ status: 400, body: { error: "validation_error" } }));
    const store = makeStore(d, s);
    await store.set("squat", FOUR_BY_EIGHT);
    await settle();
    expect(kept(d)?.waiting).toEqual([]);
    expect(store.view().byExercise.get("squat")).toBeUndefined();
  });

  it("not now (a sign-in being renewed, an exercise the server does not know yet, too many, the server's fault): kept and tried again", async () => {
    for (const status of [401, 422, 429, 500, 503]) {
      const d = disk();
      const s = server(() => ({ status, body: { error: status === 422 ? "unknown_exercise" : "x", exercises: ["squat"] } }));
      const store = makeStore(d, s);
      await store.set("squat", FOUR_BY_EIGHT);
      await settle();
      expect(kept(d)?.waiting, String(status)).toHaveLength(1);
      expect(store.view().byExercise.get("squat"), String(status)).toMatchObject({ plan: FOUR_BY_EIGHT, onPhone: true });
    }
    // The 422's change goes once the server knows the exercise.
    let knows = false;
    const d = disk();
    const s = server((r) => (knows ? keptReply(r) : { status: 422, body: { error: "unknown_exercise", exercises: ["squat"] } }));
    const store = makeStore(d, s);
    await store.set("squat", FOUR_BY_EIGHT);
    await settle();
    knows = true;
    await store.send(true);
    expect(kept(d)?.waiting).toEqual([]);
    expect(store.view().byExercise.get("squat")).toMatchObject({ plan: FOUR_BY_EIGHT, onPhone: false });
  });

  it("the list from the server replaces the phone's copy; an entry it cannot read is left out, the rest kept", async () => {
    const d = disk();
    const s = server(() => ({ status: 200, body: { ownSets: [own("plank", TWO_BY_45), { exercise: "squat", editedAt: at(-1), plan: { measuredIn: "reps", sets: [] } }, { nonsense: true }] } }));
    const store = makeStore(d, s);
    await store.refresh();
    expect([...store.view().byExercise.keys()]).toEqual(["plank"]);
    expect(kept(d)?.heard).toEqual([own("plank", TWO_BY_45)]);
  });

  it("a list asked for before a change was answered is asked for again, so it never lays old numbers over the new", async () => {
    const d = disk();
    const asked: string[] = [];
    const lists: ((raw: unknown) => void)[] = [];
    const signedIn = <T,>(request: Omit<Request, "token">, shape: Shape<T>): Promise<Answer<T>> => {
      asked.push(`${request.method} ${request.path}`);
      if (request.method === "PUT") {
        const parsed = shape.safeParse({ exercise: "squat", status: "created", editedAt: (request.body as { editedAt: string }).editedAt });
        return Promise.resolve(parsed.success ? { kind: "ok", data: parsed.data } : { kind: "no_answer" });
      }
      // A list is answered when the test says.
      return new Promise<Answer<T>>((resolve) => {
        lists.push((raw) => {
          const parsed = shape.safeParse(raw);
          resolve(parsed.success ? { kind: "ok", data: parsed.data } : { kind: "no_answer" });
        });
      });
    };
    const store = createOwnSetsStore({ file: d.file("own-sets-me.json"), signedIn, clock: () => NOW });
    await store.ready;
    const reading = store.refresh();
    await settle();
    // The person changes the squat while the list is on its way; the list then comes, from before the change.
    await store.set("squat", FOUR_BY_EIGHT);
    await settle();
    lists[0]?.({ ownSets: [] });
    await settle();
    expect(asked).toEqual([`GET ${OWN_SETS_PATH}`, `PUT ${ownSetsPath("squat")}`, `GET ${OWN_SETS_PATH}`]);
    expect(store.view().byExercise.get("squat")?.plan).toEqual(FOUR_BY_EIGHT);
    lists[1]?.({ ownSets: [own("squat", FOUR_BY_EIGHT, new Date(NOW).toISOString())] });
    await reading;
    expect(store.view().byExercise.get("squat")).toMatchObject({ plan: FOUR_BY_EIGHT, onPhone: false });
  });

  it("a file that cannot be read is never written over: it may still hold what waits", async () => {
    const writes: string[] = [];
    const broken: TextStore = { read: () => Promise.reject(new Error("unreadable")), write: (t) => (writes.push(t), Promise.resolve()) };
    const store = createOwnSetsStore({ file: broken, signedIn: server(() => "none").signedIn, clock: () => NOW });
    await store.set("squat", FOUR_BY_EIGHT);
    await settle();
    expect(writes).toEqual([]);
    expect(store.view().byExercise.get("squat")?.plan).toEqual(FOUR_BY_EIGHT);
  });

  it("stopped (signed out, or somebody else signed in): nothing more is kept or sent", async () => {
    const d = disk();
    const s = server((r) => keptReply(r));
    const store = makeStore(d, s);
    await store.ready;
    store.stop();
    await store.set("squat", FOUR_BY_EIGHT);
    await store.send(true);
    expect(s.asked).toEqual([]);
    expect(d.files.size).toBe(0);
  });
});
