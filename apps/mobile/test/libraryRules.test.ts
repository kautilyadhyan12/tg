// The Exercise Library's rules on the phone (63a): search order, the effort bands, muscle wording, which
// shapes of a figure light, and the copy kept on the phone. Every test reads the real exercise files.
import { readdirSync, readFileSync } from "node:fs";
import { EXERCISE_MUSCLES, phoneLibraryEntrySchema, readPhoneLibrary, type PhoneLibrary, type PhoneLibraryEntry } from "@app/shared";
import { describe, expect, it, vi } from "vitest";
import { DEEP_UNDER, DRAWN_MUSCLES, litMuscles, sideFor } from "../src/library/figure";
import { FIGURES } from "../src/library/figures";
import { normalise, orderWords, searchExercises } from "../src/library/search";
import { forgetHeldCopy, keptText, LIBRARY_PATH, offered, readCopy, readKept, refreshLibrary, SLICE_MS, slices, type LibraryFile } from "../src/library/store";
import { cameraWithProWords, effortOf, equipmentLine, muscleLine, muscleNames, plainWord, splitMistake, targetLine } from "../src/library/words";
import type { Answer, Request, Shape } from "../src/session/calls";

const FOLDER = new URL("../../../packages/shared/library/exercises/", import.meta.url);
const METS: Record<string, number> = { squat: 3, plank: 2.8, barbell_curl: 3.5 };

function realDownload(more: Record<string, unknown>[] = [], fingerprint = "a".repeat(64)): unknown {
  const exercises = readdirSync(FOLDER).map((name) => {
    const file = JSON.parse(readFileSync(new URL(name, FOLDER), "utf8")) as Record<string, unknown>;
    return { ...file, status: "live", met: METS[String(file.id)] ?? 3 };
  });
  return { fingerprint, version: 1, list: { exercises: [...exercises, ...more], camera: [] } };
}
function realLibrary(): PhoneLibrary {
  const read = readPhoneLibrary(realDownload());
  if (read === null) throw new Error("the real Library could not be read");
  return read;
}
const real = (id: string): PhoneLibraryEntry => {
  const found = realLibrary().exercises.find((e) => e.id === id);
  if (found === undefined) throw new Error(`no ${id}`);
  return found;
};

/** An exercise made from the plank's file with other names, its lifts not counted: for search cases the real three cannot show. */
function named(id: string, name: string, otherNames: string[] = [], change: Partial<PhoneLibraryEntry> = {}): PhoneLibraryEntry {
  const p = real("plank");
  return { ...p, lifts: null, ...change, id, text: { en: { ...p.text.en, name, otherNames } } };
}

describe("search: name matches first, then other names, then muscles, equipment and kind", () => {
  const list = [
    named("push_up", "Push-up", ["Press-up"]),
    named("pushup_plus", "Push-up Plus"),
    named("incline_push_up", "Incline Push-up"),
    named("ab_wheel", "Ab Wheel Rollout"),
    named("hollow_hold", "Hollow Body Hold", ["Hollow hold"]),
    named("calf_raise", "Calf Raise", [], { muscles: { main: ["calves"], also: ["soleus"], steady: [] } }),
    real("squat"),
    real("plank"),
    real("barbell_curl"),
  ];
  const ids = (q: string) => searchExercises(list, q).map((e) => e.id);
  it.each([
    // [what is typed, the order shown]
    ["", ["barbell_curl", "squat", "plank", "ab_wheel", "calf_raise", "hollow_hold", "incline_push_up", "push_up", "pushup_plus"]],
    ["push-up", ["push_up", "pushup_plus", "incline_push_up"]],
    ["Push up", ["push_up", "pushup_plus", "incline_push_up"]],
    ["pushup", ["push_up", "pushup_plus", "incline_push_up"]],
    ["press-up", ["push_up"]],
    ["  PLANK ", ["plank"]],
    ["front plank", ["plank"]],
    ["curl", ["barbell_curl"]],
    ["air squat", ["squat"]],
    ["biceps", ["barbell_curl"]],
    ["biceps femoris", ["squat"]],
    ["femoris", ["squat"]],
    ["hamstrings", ["squat"]],
    ["brachialis", ["barbell_curl"]],
    ["quadriceps", ["squat"]],
    ["vastus", ["squat"]],
    ["barbell", ["barbell_curl"]],
    ["glutes", ["squat"]],
    ["abs", ["plank", "ab_wheel", "hollow_hold", "incline_push_up", "push_up", "pushup_plus"]],
    ["strength", ["barbell_curl", "squat", "plank", "ab_wheel", "calf_raise", "hollow_hold", "incline_push_up", "push_up", "pushup_plus"]],
    ["burpee", []],
    // What people type for a muscle (L6): searched as the words it stands for.
    ["quads", ["squat"]],
    ["core", ["plank", "ab_wheel", "hollow_hold", "incline_push_up", "push_up", "pushup_plus"]],
    ["bis", ["barbell_curl"]],
    ["hams", ["squat"]],
    ["pecs", []],
    // An alias is matched as itself too (round one's re-check, N1): the word in a name still finds it.
    ["raise calf", ["calf_raise"]],
    ["calf", ["calf_raise"]],
    ["calves", ["calf_raise"]],
    ["éxercise", []],
    ["!!!", ["barbell_curl", "squat", "plank", "ab_wheel", "calf_raise", "hollow_hold", "incline_push_up", "push_up", "pushup_plus"]],
  ])("%j → %j", (q, want) => {
    expect(ids(q)).toEqual(want);
  });

  it("marks and capitals are ignored both ways", () => {
    expect(normalise("Crème  Brûlée-Curl")).toBe("creme brulee curl");
  });
});

describe("63h: the most common first (Kd, 2026-12-29: \"improve the listing of exercises in the libary instead of a to z\")", () => {
  const logged = (count: number) => ({ lifts: { count } });
  const names = (list: readonly PhoneLibraryEntry[], q = "") => searchExercises(list, q).map((e) => e.text.en.name);

  it.each<[string, PhoneLibraryEntry[], string[]]>([
    ["the more logged one, whatever its name", [named("a", "Arm Circle", [], logged(5)), named("z", "Zottman Curl", [], logged(6))], ["Zottman Curl", "Arm Circle"]],
    ["one with a count before one with none, though it be a count of none", [named("a", "Arm Circle"), named("z", "Zottman Curl", [], logged(0))], ["Zottman Curl", "Arm Circle"]],
    ["two alike A to Z", [named("z", "Zottman Curl", [], logged(5)), named("a", "Arm Circle", [], logged(5))], ["Arm Circle", "Zottman Curl"]],
    ["those with none A to Z", [named("z", "Zottman Curl"), named("m", "Mountain Climber"), named("a", "Arm Circle")], ["Arm Circle", "Mountain Climber", "Zottman Curl"]],
  ])("%s", (_, list, want) => {
    expect(names(list)).toEqual(want);
    expect(names([...list].reverse())).toEqual(want);
  });

  it("the real Library opens on the lifts people log most, and ends with those nobody has counted, A to Z", () => {
    const library = realLibrary().exercises;
    const shown = searchExercises(library, "");
    expect(shown).toHaveLength(library.length);
    expect(shown.slice(0, 8).map((e) => e.text.en.name)).toEqual([
      "Flat Bench Press, Medium Grip", "Barbell Back Squat", "Conventional Barbell Deadlift", "Barbell Overhead Press", "Barbell Curl", "Incline Barbell Bench Press", "Bent-Over Barbell Row", "Dumbbell Shoulder Press",
    ]);
    const counts = shown.map((e) => e.lifts?.count ?? -1);
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
    const last = shown.filter((e) => e.lifts === null).map((e) => e.text.en.name);
    expect(last.length).toBeGreaterThan(0);
    expect(shown.slice(-last.length).map((e) => e.text.en.name)).toEqual(last);
    expect(last).toEqual([...last].sort((a, b) => a.localeCompare(b, "en")));
  });

  it("a search keeps its best match first, then the most common", () => {
    // Squat is the whole name; two begin with it; the back squat, logged most of all, is only then.
    expect(names(realLibrary().exercises, "squat").slice(0, 5)).toEqual(["Squat", "Squat Jump", "Squat Jack", "Barbell Back Squat", "Barbell Front Squat"]);
    expect(names(realLibrary().exercises, "bench press").slice(0, 3)).toEqual(["Flat Bench Press, Medium Grip", "Incline Barbell Bench Press", "Flat Bench Press, Close Grip"]);
  });

  // Round one, H2: the line over the cards said "Most common first" over lists that were only A to Z.
  it.each<[string, PhoneLibraryEntry[], string | null]>([
    ["two counted: the most common of them is first", [named("a", "Arm Circle", [], logged(5)), named("z", "Zottman Curl", [], logged(6)), named("m", "Mountain Climber")], "Most common first"],
    ["none counted: A to Z", [named("a", "Arm Circle"), named("z", "Zottman Curl")], "A to Z"],
    ["one counted among others, first by its count and the rest A to Z: neither is true of the whole", [named("a", "Arm Circle"), named("z", "Zottman Curl", [], logged(6))], null],
    ["one exercise has no order", [named("z", "Zottman Curl", [], logged(6))], null],
    ["one exercise with no count neither", [named("a", "Arm Circle")], null],
    ["nothing", [], null],
  ])("what the line over the cards says: %s", (_, list, want) => {
    expect(orderWords(searchExercises(list, ""))).toBe(want);
  });

  it("the real Library by equipment: the weight plate's and the pipe's say A to Z, the barbell's and the whole one Most common first", () => {
    const all = searchExercises(realLibrary().exercises, "");
    const saying = (kit: string) => orderWords(all.filter((e) => e.equipment.includes(kit)));
    expect([orderWords(all), saying("barbell"), saying("weight_plate"), saying("pvc_pipe"), saying("kettlebell")]).toEqual(["Most common first", "Most common first", "A to Z", "A to Z", null]);
  });

  it("a list kept on the phone from before the counts is A to Z, as it was", () => {
    const before = realLibrary().exercises.map((e) => ({ ...e, lifts: null }));
    expect(names(before)).toEqual(names(before).sort((a, b) => a.localeCompare(b, "en")));
    expect(orderWords(before)).toBe("A to Z");
  });
});

describe("effort: the Compendium's own bands", () => {
  it.each([
    [null, null],
    [0, null],
    [-1, null],
    [Number.NaN, null],
    [1, "light"],
    [2.8, "light"],
    [2.99, "light"],
    [3, "moderate"],
    [3.5, "moderate"],
    [5.99, "moderate"],
    [6, "vigorous"],
    [8, "vigorous"],
  ])("MET %s → %s", (met, effort) => {
    expect(effortOf(met)).toBe(effort);
  });
});

describe("the words an exercise is shown with", () => {
  it.each([
    [["rectus_femoris", "vastus_lateralis", "vastus_medialis", "glute_max"], "Quadriceps (rectus femoris, vastus lateralis, vastus medialis) · Glutes (gluteus maximus)"],
    [["abs", "transverse_abdominis"], "Abs (rectus abdominis) · Transverse abdominis"],
    [["adductors", "adductor_magnus", "tibialis"], "Adductors · Adductor magnus · Tibialis anterior"],
    [["rotator_cuff"], "Rotator cuff"],
    [["obliques", "lower_back", "serratus"], "Obliques · Lower back (erector spinae) · Serratus anterior"],
    [["gluteus_minimus"], "Gluteus minimus"],
    [[], ""],
  ])("%j → %s", (muscles, line) => {
    expect(muscleLine(muscles)).toBe(line);
  });

  it("a card gives the plain names alone, each once", () => {
    expect(muscleNames(real("squat").muscles.main)).toBe("Quadriceps · Glutes");
  });

  it("the real three's targets and equipment", () => {
    expect(targetLine(real("squat"))).toBe("3 × 12 reps");
    expect(targetLine(real("plank"))).toBe("3 × 30 s");
    expect(targetLine(real("plank"), false)).toBe("3 sets of 30 s");
    expect(equipmentLine(real("plank"))).toBe("No equipment");
    expect(equipmentLine(real("barbell_curl"))).toBe("Barbell");
    expect(equipmentLine({ ...real("barbell_curl"), equipment: ["barbell", "bench"] })).toBe("Barbell +1");
    expect(targetLine({ ...real("plank"), set: { measuredIn: "distance", eachSide: false, sidesTakeTurns: false, changeHandsEachSet: false, start: { sets: 3 } } })).toBeNull();
  });

  it("a word the phone does not know is shown plainly", () => {
    expect(plainWord("gluteus_minimus")).toBe("Gluteus minimus");
    expect(plainWord("_")).toBe("_");
  });
});

describe("a mistake as what goes wrong and how to put it right", () => {
  it.each([
    ["Heels lift off the floor. Keep your whole foot down.", "Heels lift off the floor.", "Keep your whole foot down."],
    ["Hips sag, e.g. toward the floor. Brace your abdominals.", "Hips sag, e.g. toward the floor.", "Brace your abdominals."],
    ["Feet approx. 10 cm too wide. Bring them in.", "Feet approx. 10 cm too wide.", "Bring them in."],
    ["Knees bend.", "Knees bend.", null],
    ["Breath is held. Keep breathing. Count each breath.", "Breath is held.", "Keep breathing. Count each breath."],
  ])("%j", (says, wrong, fix) => {
    expect(splitMistake(says)).toEqual({ wrong, fix });
  });
});

describe("the figures and the muscle list hold each other", () => {
  it("every muscle of the list is drawn on the figures, or is a deep one that lights a drawn one", () => {
    const missing = EXERCISE_MUSCLES.filter((m) => !DRAWN_MUSCLES.has(m) && !(m in DEEP_UNDER));
    expect(missing).toEqual([]);
    for (const under of Object.values(DEEP_UNDER)) expect(DRAWN_MUSCLES.has(under)).toBe(true);
  });

  it("a figure names only words of the list", () => {
    const list = new Set<string>(EXERCISE_MUSCLES);
    const strangers = Object.values(FIGURES).flatMap((parts) => parts.map((p) => p.m).filter((m) => m !== "" && !list.has(m)));
    expect(strangers).toEqual([]);
  });

  it("the male and female figures show the same muscles on each side", () => {
    const on = (name: keyof typeof FIGURES) => [...new Set(FIGURES[name].map((p) => p.m).filter((m) => m !== ""))].sort();
    expect(on("female-front")).toEqual(on("male-front"));
    expect(on("female-back")).toEqual(on("male-back"));
  });

  it("each row lights its muscles; a deep one lights the drawn one over it, never above that one's own row", () => {
    const lit = litMuscles(real("plank").muscles);
    expect(lit.get("abs")).toBe("main");
    expect(lit.get("obliques")).toBe("also");
    expect(lit.get("infraspinatus")).toBe("steady");
    expect(litMuscles({ main: ["infraspinatus"], also: [], steady: ["rotator_cuff"] }).get("infraspinatus")).toBe("main");
    expect(litMuscles({ main: ["rotator_cuff"], also: ["infraspinatus"], steady: [] }).get("infraspinatus")).toBe("main");
  });

  it.each([
    [["biceps"], "front"],
    [["rectus_femoris", "vastus_lateralis", "vastus_medialis", "glute_max"], "front"],
    [["glute_max", "biceps_femoris"], "back"],
    [["lats"], "back"],
    [["abs", "transverse_abdominis"], "front"],
    [["side_delts"], "front"],
    [["gluteus_minimus"], "front"],
  ])("the figure for main %j is the %s", (main, side) => {
    expect(sideFor(main)).toBe(side);
  });
});

describe("the copy kept on the phone", () => {
  const memory = (text: string | null = null): LibraryFile & { text: string | null; writes: number } => {
    const f = {
      text,
      writes: 0,
      read: () => Promise.resolve(f.text),
      write: (t: string) => {
        f.text = t;
        f.writes += 1;
        return Promise.resolve();
      },
    };
    return f;
  };
  /** The server as the store asks it: each call's request kept, its reply read through the store's shape. */
  const server = (reply: { status: "ok"; body: unknown } | { status: "none" }) => {
    const asked: Omit<Request, "token">[] = [];
    const ask = <T>(request: Omit<Request, "token">, shape: Shape<T>): Promise<Answer<T>> => {
      asked.push(request);
      if (reply.status === "none") return Promise.resolve({ kind: "no_answer" });
      const read = shape.safeParse(reply.body);
      return Promise.resolve(read.success ? { kind: "ok", data: read.data } : { kind: "no_answer" });
    };
    return { ask, asked };
  };

  it("the first open asks with no copy, keeps the download, and offers the live ones", async () => {
    const file = memory();
    const s = server({ status: "ok", body: realDownload([{ ...real("plank"), id: "old_crunch", status: "retired" }]) });
    const state = await refreshLibrary(s.ask, file, null);
    expect(s.asked).toEqual([{ method: "GET", path: LIBRARY_PATH }]);
    expect(file.writes).toBe(1);
    expect(state.kind === "ready" ? offered(state.library).map((e) => e.id).sort() : state.kind).toEqual(readdirSync(FOLDER).map((name) => name.replace(/.json$/, "")).sort());
    expect(state.kind === "ready" ? state.library.exercises.some((e) => e.id === "old_crunch") : false).toBe(true);
  });

  it("with a copy, it asks with the copy's fingerprint; not changed keeps the copy and writes nothing", async () => {
    const kept = realLibrary();
    const file = memory(JSON.stringify(realDownload()));
    const s = server({ status: "ok", body: null });
    const state = await refreshLibrary(s.ask, file, kept);
    expect(s.asked[0]?.etag).toBe(`"${"a".repeat(64)}"`);
    expect(file.writes).toBe(0);
    expect(state).toEqual({ kind: "ready", library: kept, fresh: true });
  });

  it("a newer copy replaces the kept one", async () => {
    const file = memory(JSON.stringify(realDownload()));
    const newer = realDownload([], "b".repeat(64));
    const state = await refreshLibrary(server({ status: "ok", body: newer }).ask, file, realLibrary());
    expect(state.kind === "ready" ? state.library.fingerprint : null).toBe("b".repeat(64));
    expect((await readKept(file))?.fingerprint).toBe("b".repeat(64));
  });

  it("no internet: the kept copy stands; with none, the Library says it could not load", async () => {
    const kept = realLibrary();
    expect(await refreshLibrary(server({ status: "none" }).ask, memory(), kept)).toEqual({ kind: "ready", library: kept, fresh: false });
    expect(await refreshLibrary(server({ status: "none" }).ask, memory(), null)).toEqual({ kind: "failed" });
  });

  it("no Library published yet (404) and none kept: the phone says so, and never that the connection failed", async () => {
    const refused = <T>(): Promise<Answer<T>> =>
      Promise.resolve({ kind: "refused", status: 404, error: "no_library", message: "No Library yet.", retryAfterSeconds: null, robotCheckKey: null, body: null });
    expect(await refreshLibrary(refused, memory(), null)).toEqual({ kind: "none" });
    const kept = realLibrary();
    expect(await refreshLibrary(refused, memory(), kept)).toEqual({ kind: "ready", library: kept, fresh: false });
  });

  it("a reply that is not a Library is never kept", async () => {
    const file = memory();
    const state = await refreshLibrary(server({ status: "ok", body: { error: "nope" } }).ask, file, null);
    expect(state).toEqual({ kind: "failed" });
    expect(file.writes).toBe(0);
  });

  it("a kept file that cannot be read is no copy", async () => {
    expect(await readKept(memory("{not json"))).toBeNull();
    expect(await readKept(memory(JSON.stringify({ hello: 1 })))).toBeNull();
    expect(await readKept(memory(null))).toBeNull();
  });
});

describe("53m-iii: the copy kept on the phone, read once and a slice at a time", () => {
  /** A file as the phone's: its stamp is its own and changes each time it is written; how often it was read is counted. */
  let files = 0;
  const phoneFile = (text: string | null = null) => {
    files += 1;
    const own = files;
    const f = {
      text,
      written: 0,
      reads: 0,
      read: () => {
        f.reads += 1;
        return Promise.resolve(f.text);
      },
      write: (t: string) => {
        f.text = t;
        f.written += 1;
        return Promise.resolve();
      },
      stamp: () => (f.text === null ? null : { name: "library-me.json", mark: `${String(own)}:${String(f.written)}` }),
    };
    return f;
  };
  const askWith = (body: unknown) => <T>(_request: Omit<Request, "token">, shape: Shape<T>): Promise<Answer<T>> => {
    const read = shape.safeParse(body);
    return Promise.resolve(read.success ? { kind: "ok", data: read.data } : { kind: "no_answer" });
  };

  it("kept one exercise to a line, it reads back as the download did, a fact this phone does not know kept for a newer one", async () => {
    const raw = realDownload([{ ...real("plank"), id: "new_fact", says: "a fact from a newer server" }]);
    const text = await keptText(raw);
    const lines = text.split("\n");
    expect(lines).toHaveLength(readdirSync(FOLDER).length + 2);
    expect(await readCopy(text)).toEqual(readPhoneLibrary(raw));
    expect(lines.at(-1)).toContain("a fact from a newer server");
  });

  it("a copy kept before 53m-iii, the download on one line, still reads", async () => {
    const raw = realDownload();
    expect(await readCopy(JSON.stringify(raw))).toEqual(readPhoneLibrary(raw));
  });

  it("a Library with no exercises keeps and reads back", async () => {
    const raw = { fingerprint: "a".repeat(64), version: 1, list: { exercises: [], camera: [] } };
    const text = await keptText(raw);
    expect(text).not.toContain("\n");
    expect(await readCopy(text)).toEqual(readPhoneLibrary(raw));
  });

  it("a copy with a line lost or broken is no copy, never a Library short of exercises (its fingerprint would stop the whole one coming again)", async () => {
    const text = await keptText(realDownload());
    const lines = text.split("\n");
    expect(await readKept(phoneFile(lines.slice(0, -1).join("\n")))).toBeNull();
    expect(await readKept(phoneFile([...lines.slice(0, -1), lines.at(-1)?.slice(0, 40) ?? ""].join("\n")))).toBeNull();
    expect(await readKept(phoneFile([...lines, lines.at(-1) ?? ""].join("\n")))).toBeNull();
  });

  it("pages asking at once, and after, share one reading; a file that changed is read again", async () => {
    forgetHeldCopy();
    const file = phoneFile(await keptText(realDownload()));
    const [a, b] = await Promise.all([readKept(file), readKept(file)]);
    expect(a).not.toBeNull();
    expect(b).toBe(a);
    expect(await readKept(file)).toBe(a);
    expect(file.reads).toBe(1);
    await file.write(await keptText(realDownload([], "c".repeat(64))));
    expect((await readKept(file))?.fingerprint).toBe("c".repeat(64));
    expect(file.reads).toBe(2);
  });

  it("a newer copy from the server is held as it is kept: no page reads the file again for it", async () => {
    forgetHeldCopy();
    const file = phoneFile(await keptText(realDownload()));
    const kept = await readKept(file);
    const state = await refreshLibrary(askWith(realDownload([], "b".repeat(64))), file, kept);
    expect(file.written).toBe(1);
    expect(await readKept(file)).toBe(state.kind === "ready" ? state.library : null);
    expect(file.reads).toBe(1);
  });

  it("the server's newer copy has its exercises checked once, not twice", async () => {
    const raw = realDownload([], "b".repeat(64));
    const check = vi.spyOn(phoneLibraryEntrySchema, "safeParse");
    try {
      await refreshLibrary(askWith(raw), phoneFile(), null);
      expect(check).toHaveBeenCalledTimes(readdirSync(FOLDER).length);
    } finally {
      check.mockRestore();
    }
  });

  it("a copy the server sends that is not a Library is still refused whole, as before", async () => {
    const file = phoneFile();
    expect(await refreshLibrary(askWith({ fingerprint: "nope", version: 1, list: { exercises: [] } }), file, null)).toEqual({ kind: "failed" });
    expect(file.written).toBe(0);
  });

  it("the reading gives the phone back once each slice: never while the clock stands still, then after every SLICE_MS of reading", async () => {
    let clock = 0;
    const step = slices(() => clock);
    expect(step()).toBeUndefined();
    clock += SLICE_MS - 1;
    expect(step()).toBeUndefined();
    clock += 1;
    const wait = step();
    expect(wait).toBeInstanceOf(Promise);
    await wait;
    expect(step()).toBeUndefined();
  });

  it("read in slices, a Library of 2000 exercises gives the phone back between them, and reads as it would whole", async () => {
    const plank = real("plank");
    const raw = { fingerprint: "a".repeat(64), version: 1, list: { exercises: Array.from({ length: 2000 }, (_, n) => ({ ...plank, id: `plank_${String(n)}` })), camera: [] } };
    const text = await keptText(raw);
    let asked = 0;
    let gave = 0;
    const library = await readCopy(text, () => {
      asked += 1;
      if (asked % 100 !== 0) return undefined;
      gave += 1;
      return Promise.resolve();
    });
    expect(library).toEqual(readPhoneLibrary(raw));
    // Once after each line, then once after each exercise is checked.
    expect(asked).toBe(4000);
    expect(gave).toBe(40);
  });

  it("every reader gives the phone back while it reads, under a clock that moves: the kept copy, and the server's newer copy", async () => {
    forgetHeldCopy();
    const kept = await keptText(realDownload(), () => undefined);
    let clock = 0;
    const now = vi.spyOn(Date, "now").mockImplementation(() => (clock += 5));
    const timers = vi.spyOn(globalThis, "setTimeout");
    const gaveBack = () => timers.mock.calls.filter(([, ms]) => ms === 0).length;
    try {
      await readKept(phoneFile(kept));
      const afterKept = gaveBack();
      expect(afterKept).toBeGreaterThan(0);
      await refreshLibrary(askWith(realDownload([], "b".repeat(64))), phoneFile(), null);
      expect(gaveBack()).toBeGreaterThan(afterKept);
    } finally {
      now.mockRestore();
      timers.mockRestore();
    }
  });

  it("a reading that failed for a moment is not held: the next page reads the copy again (round one, L1)", async () => {
    forgetHeldCopy();
    const file = phoneFile(await keptText(realDownload()));
    const plain = file.read;
    file.read = () => {
      file.read = plain;
      return Promise.reject(new Error("the phone was busy"));
    };
    expect(await readKept(file)).toBeNull();
    expect((await readKept(file))?.fingerprint).toBe("a".repeat(64));
  });

  it("a newer copy the phone did not write (an account being deleted) is never held as the file's (round one, L2)", async () => {
    forgetHeldCopy();
    const file = phoneFile(await keptText(realDownload()));
    const kept = await readKept(file);
    file.write = () => Promise.resolve();
    await refreshLibrary(askWith(realDownload([], "b".repeat(64))), file, kept);
    expect((await readKept(file))?.fingerprint).toBe("a".repeat(64));
  });

  it("a copy kept before 53m-iii is written again one exercise to a line once read, and held as the new file (round one, L3)", async () => {
    forgetHeldCopy();
    const raw = realDownload();
    const file = phoneFile(JSON.stringify(raw));
    const library = await readKept(file);
    expect(library).toEqual(readPhoneLibrary(raw));
    // Kept again after the page has its copy.
    await vi.waitFor(() => {
      expect(file.written).toBe(1);
    });
    expect(file.text?.split("\n")).toHaveLength(readdirSync(FOLDER).length + 1);
    expect(await readCopy(file.text ?? "")).toEqual(library);
    expect(await readKept(file)).toBe(library);
    expect(file.reads).toBe(1);
  });

  it("a file written while it was read: read again at the next page, and an old copy is never written over the newer one (round one, T2)", async () => {
    forgetHeldCopy();
    const newer = JSON.stringify(realDownload([], "c".repeat(64)));
    const file = phoneFile(JSON.stringify(realDownload()));
    const plain = file.read;
    file.read = () => {
      file.read = plain;
      // Written by somebody else after the file's mark was taken, before its words were read.
      file.text = newer;
      file.written += 1;
      return plain();
    };
    expect((await readKept(file))?.fingerprint).toBe("c".repeat(64));
    await new Promise((settled) => setTimeout(settled, 50));
    expect(file.text).toBe(newer);
    expect((await readKept(file))?.fingerprint).toBe("c".repeat(64));
    expect(file.reads).toBe(2);
  });

  it("a kept copy with a broken line is none, said as none, never thrown (round one, L4)", async () => {
    const lines = (await keptText(realDownload())).split("\n");
    await expect(readCopy([...lines.slice(0, -1), "{broken"].join("\n"))).resolves.toBeNull();
    await expect(readCopy("{broken")).resolves.toBeNull();
  });
});

describe("what KWAZO Pro adds, in the label's own words (65f's review, T1)", () => {
  it.each([
    ["camera_coaches", "Auto rep count & form check come with KWAZO Pro."],
    ["camera_counts", "Auto rep count comes with KWAZO Pro."],
  ] as const)("%s", (level, want) => {
    expect(cameraWithProWords(level)).toBe(want);
  });
});
