import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { keptSavedEntrySchema, keptSavedFrameSchema, readPhoneLibrary, type PhoneLibrary, type PlannedExercise, type RunExercise } from "@app/shared";
import { createHowTos } from "../src/camera/howTos";
import { dayOf, exercisesInUse, keepsExercises, noteExercisesDone, pruneExercisesDone, ROOM_BYTES, toRemove, USED_FOR_MS, type KeptOne } from "../src/library/mediaRoom";
import { forgetStores, idsOf, readWorkout, storeFor } from "../src/library/myWorkout";
import { createSavedStore, entryOf } from "../src/library/savedWorkouts";
import { exerciseMedia, filesOf, mediaOfExercises } from "../src/library/store";
import { startRun, press } from "../src/library/workoutRun";
import { createRunStore } from "../src/library/workoutRunStore";
import { workoutWaiting } from "../src/library/workoutSaving";

// The room exercise downloads may take on a phone (ROADMAP Stage 5 53m-ii; Kd, 2026-12-18): 40 MB, the file shown longest ago
// going first, never one of an exercise somebody on the phone uses. The worst thing it could do: a member with no signal starts a
// saved workout and its clip or voice has been removed. So the first test is a saved workout kept on the phone with no signal,
// made by the app's own saved workouts, keeping its exercise against everything else; then every class of case, each file made by
// the app's own writer (My Workout's store, a real workout ended, the coach's own note), never by a shape this rule wrote itself.

const MB = 1_000_000;
const NOW = Date.parse("2026-12-18T18:00:00.000Z");
const TODAY = dayOf(NOW);
const ME = "11111111-1111-4111-8111-111111111111";
const THEM = "22222222-2222-4222-8222-222222222222";
const SAVED_ID = "33333333-3333-4333-8333-333333333333";
const WORKOUT_ID = "44444444-4444-4444-8444-444444444444";
/** A downloaded file's name: 64 hex digits, as a sha256. */
const file = (seed: string, kind: "webp" | "mp4" | "m4a") => {
  if (!/^[0-9a-f]+$/.test(seed)) throw new Error("a seed of hex digits only");
  return `${seed.repeat(64).slice(0, 64)}.${kind}`;
};

/** A file the app keeps, read back and written as the phone's own. */
function memory(text: string | null = null) {
  let kept = text;
  return {
    read: () => Promise.resolve(kept),
    write: (t: string) => {
      kept = t;
      return Promise.resolve();
    },
    text: () => kept ?? "",
  };
}
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));
const FOLDER = new URL("../../../packages/shared/library/exercises/", import.meta.url);
/** A Library copy as the phone keeps it, of these real exercises, each changed as `change` says (another channel's own files). */
function libraryOf(ids: readonly string[], change: (e: Record<string, unknown>) => Record<string, unknown> = (e) => e): PhoneLibrary {
  const exercises = ids.map((id) => change({ ...(JSON.parse(readFileSync(new URL(`${id}.json`, FOLDER), "utf8")) as Record<string, unknown>), status: "live", met: 5 }));
  const library = readPhoneLibrary({ fingerprint: "a".repeat(64), version: 1, list: { exercises, camera: [] } });
  if (library === null) throw new Error("the Library copy does not read");
  return library;
}
const planned = (exercise: string): PlannedExercise => ({ exercise, measuredIn: "reps", sets: [{ target: 10, weightGrams: null, restSeconds: 60 }] });

describe("the worst thing first: a saved workout made with no signal keeps its exercise's files past the room", () => {
  it("the save waiting for the server names the goblet squat, and its clip and voice stay while older files of no use go", async () => {
    const copy = memory();
    const waiting = memory();
    const saved = createSavedStore({ owner: ME, copy, waiting, signedIn: () => Promise.resolve({ kind: "no_answer" }), newId: () => SAVED_ID, clock: () => NOW });
    await saved.ready;
    const made = await saved.save({ savedId: null, name: "Legs", exercises: [planned("kettlebell_goblet_squat")] });
    expect(made.kept).toBe("kept");
    saved.stop();
    const used = exercisesInUse([{ name: `saved-changes-${ME}.json`, text: waiting.text() }], NOW);
    expect([...used]).toEqual(["kettlebell_goblet_squat"]);
    // Its files, as the Library kept on the phone names them: its picture, small picture, question picture, clip and voice.
    const library = libraryOf(["kettlebell_goblet_squat", "sumo_squat", "prisoner_squat"], (e) =>
      e.id === "kettlebell_goblet_squat" ? { ...e, voice: { name: file("a", "m4a"), howTo: file("b", "m4a") } } : e,
    );
    const goblet = library.exercises.find((e) => e.id === "kettlebell_goblet_squat");
    const sumo = library.exercises.find((e) => e.id === "sumo_squat");
    if (goblet === undefined || sumo === undefined || goblet.clip === null || sumo.clip === null) throw new Error("no clip");
    const keep = mediaOfExercises([filesOf(library)], used);
    expect([...keep].sort()).toEqual(exerciseMedia(goblet).sort());
    expect(keep.has(goblet.clip.file) && keep.has(file("a", "m4a")) && keep.has(file("b", "m4a"))).toBe(true);
    // Its clip and voice were shown longest ago of all: without the save they would go first.
    const files: KeptOne[] = [
      { name: goblet.clip.file, bytes: 20 * MB, shownDay: TODAY - 300 },
      { name: file("a", "m4a"), bytes: 1 * MB, shownDay: TODAY - 300 },
      { name: sumo.clip.file, bytes: 15 * MB, shownDay: TODAY - 40 },
      { name: file("d", "mp4"), bytes: 15 * MB, shownDay: TODAY - 20 },
    ];
    expect(toRemove(files, (n) => keep.has(n))).toEqual([sumo.clip.file]);
    // Nothing keeping it: the goblet squat's clip is the first to go.
    expect(toRemove(files, () => false)).toEqual([goblet.clip.file]);
  });
});

describe("which files go: past the room only, the one shown longest ago first, never a kept one", () => {
  const f = (seed: string, mb: number, ago: number, kind: "webp" | "mp4" | "m4a" = "mp4"): KeptOne => ({ name: file(seed, kind), bytes: mb * MB, shownDay: TODAY - ago });
  const none = () => false;
  const cases: { title: string; files: KeptOne[]; kept?: string[]; room?: number; out: string[] }[] = [
    { title: "under the room: nothing, however old", files: [f("a", 10, 900), f("b", 10, 800)], out: [] },
    { title: "exactly the room: nothing", files: [f("a", 20, 900), f("b", 20, 800)], out: [] },
    { title: "one byte over: the oldest goes", files: [{ ...f("a", 20, 900), bytes: 20 * MB + 1 }, f("b", 20, 800)], out: [file("a", "mp4")] },
    { title: "over: the oldest goes, and the rest stay once it fits", files: [f("1", 15, 1), f("2", 15, 300), f("3", 15, 30)], out: [file("2", "mp4")] },
    { title: "still over after the oldest: the next oldest goes too", files: [f("1", 39, 1), f("2", 2, 300), f("3", 2, 30)], out: [file("2", "mp4"), file("3", "mp4")] },
    { title: "small old files go before one big new one", files: [f("e", 38, 0), ...["1", "2", "3", "4", "5"].map((s) => f(s, 1, 100, "webp"))], out: ["1", "2", "3"].map((s) => file(s, "webp")) },
    { title: "shown the same day: by name", files: [f("b", 30, 5), f("a", 30, 5)], out: [file("a", "mp4")] },
    { title: "a kept one is passed over, however old", files: [f("e", 30, 900), f("f", 30, 10)], kept: [file("e", "mp4")], out: [file("f", "mp4")] },
    { title: "everything kept: nothing goes, and the folder stays over", files: [f("e", 30, 900), f("f", 30, 10)], kept: [file("e", "mp4"), file("f", "mp4")], out: [] },
    {
      title: "an unfinished download and the folder's own note count, and never go",
      files: [{ name: `${file("d", "mp4")}.part`, bytes: 30 * MB, shownDay: 0 }, { name: "shown.json", bytes: 1 * MB, shownDay: 0 }, { name: "shown.json.next", bytes: 1 * MB, shownDay: 0 }, f("c", 15, 10)],
      out: [file("c", "mp4")],
    },
    { title: "a name that is not a download's never goes", files: [{ name: "notes.txt", bytes: 50 * MB, shownDay: 0 }], out: [] },
    { title: "a smaller room, as a test's", files: [f("a", 2, 9), f("b", 2, 8)], room: 3 * MB, out: [file("a", "mp4")] },
  ];
  it.each(cases)("$title", ({ files, kept, room, out }) => {
    const keep = new Set(kept ?? []);
    expect(toRemove(files, kept === undefined ? none : (n) => keep.has(n), room ?? ROOM_BYTES)).toEqual(out);
  });

  it("the room is 40 MB as a phone's Settings count it, and 90 days for an exercise done", () => {
    expect(ROOM_BYTES).toBe(40_000_000);
    expect(USED_FOR_MS).toBe(90 * 86_400_000);
  });
});

describe("which exercises are in use, from each person's own files as the app writes them", () => {
  const goblet: RunExercise = {
    exercise: "kettlebell_goblet_squat",
    name: "Kettlebell Goblet Squat",
    kind: "strength",
    measuredIn: "reps",
    barbell: false,
    sets: [{ target: 10, weightGrams: null, restSeconds: null }],
  };
  const curl: RunExercise = { ...goblet, exercise: "barbell_curl", name: "Barbell Curl", barbell: true };

  it("My Workout, as its own store writes it, of me and of another person on this phone", async () => {
    forgetStores();
    const mine = memory();
    const store = storeFor(ME, mine);
    await store.ready;
    store.add("squat");
    store.add("plank");
    await settled();
    expect(idsOf(readWorkout(mine.text()))).toEqual(["squat", "plank"]);
    const theirs = memory();
    const other = storeFor(THEM, theirs);
    await other.ready;
    other.add("sumo_squat");
    await settled();
    forgetStores();
    const used = exercisesInUse(
      [
        { name: `my-workout-${ME}.json`, text: mine.text() },
        { name: `my-workout-${THEM}.json`, text: theirs.text() },
      ],
      NOW,
    );
    expect([...used].sort()).toEqual(["plank", "squat", "sumo_squat"]);
  });

  it("the list My Workout kept before 64a-i, and a file half written (its second file)", () => {
    const used = exercisesInUse(
      [
        { name: `my-workout-${ME}.json`, text: JSON.stringify({ v: 1, ids: ["squat_jack"] }) },
        { name: `my-workout-${THEM}.json.next`, text: JSON.stringify({ v: 2, name: "", items: [{ id: "squat_jump", plan: null }], from: null, base: null }) },
      ],
      NOW,
    );
    expect([...used].sort()).toEqual(["squat_jack", "squat_jump"]);
  });

  it("the saved workouts' copy, by its list and by the whole of each", () => {
    const listed = { ...entryOf(SAVED_ID, "Legs", "2026-12-01T10:00:00.000Z", [planned("sumo_squat")]), whole: null };
    const whole = entryOf("55555555-5555-4555-8555-555555555555", "Arms", "2026-12-01T10:00:00.000Z", [planned("barbell_curl")]);
    const frame = { v: 1, most: 10, exercisesMost: 50, entries: [listed, whole] };
    expect(keptSavedFrameSchema.safeParse(frame).success).toBe(true);
    for (const e of frame.entries) expect(keptSavedEntrySchema.safeParse(e).success).toBe(true);
    expect([...exercisesInUse([{ name: `saved-workouts-${ME}.json`, text: JSON.stringify(frame) }], NOW)].sort()).toEqual(["barbell_curl", "sumo_squat"]);
  });

  it("the workout being done, and one ended and not yet on the server; ending it notes its exercises done, with a set of each", async () => {
    const run = memory();
    const waitingFile = memory();
    const done: { exercises: readonly string[]; at: number }[] = [];
    let clock = NOW;
    const store = createRunStore({
      file: run,
      waiting: workoutWaiting(waitingFile, () => Promise.resolve({ kind: "later" as const })),
      platform: "android",
      appVersion: "1",
      clock: () => clock,
      exercisesDone: (exercises, at) => done.push({ exercises, at }),
    });
    await store.ready;
    expect(store.start({ workoutId: WORKOUT_ID, name: "Legs", now: NOW, timeZone: "UTC", exercises: [goblet, curl] })).toBe("started");
    await settled();
    expect([...exercisesInUse([{ name: `workout-now-${ME}.json`, text: run.text() }], NOW)].sort()).toEqual(["barbell_curl", "kettlebell_goblet_squat"]);
    // One set of the goblet squat done, the curl skipped, then End.
    clock += 30_000;
    store.press({ kind: "main" }, clock);
    clock += 1_000;
    store.press({ kind: "end" }, clock);
    await settled();
    expect(done).toEqual([{ exercises: ["kettlebell_goblet_squat"], at: clock }]);
    expect([...exercisesInUse([{ name: `workouts-${ME}.json`, text: waitingFile.text() }], NOW)]).toEqual(["kettlebell_goblet_squat"]);
  });

  it("a workout ended with no set done notes nothing", async () => {
    const done: unknown[] = [];
    const store = createRunStore({ file: memory(), waiting: workoutWaiting(memory(), () => Promise.resolve({ kind: "later" as const })), platform: "android", appVersion: "1", clock: () => NOW, exercisesDone: (e) => done.push(e) });
    await store.ready;
    store.start({ workoutId: WORKOUT_ID, name: "Legs", now: NOW, timeZone: "UTC", exercises: [goblet] });
    store.press({ kind: "end" }, NOW + 1_000);
    await settled();
    expect(done).toEqual([]);
  });

  it("done in the last 90 days, by the person's own note: kept until 90 days have passed, and a clock set back keeps it", async () => {
    const note = memory();
    await noteExercisesDone(note, ["plank"], NOW - 95 * 86_400_000);
    await noteExercisesDone(note, ["squat"], NOW - 10 * 86_400_000);
    expect(Object.keys(JSON.parse(note.text()) as object).sort()).toEqual(["plank", "squat"]);
    // Written again, it drops what is past 90 days by then.
    await noteExercisesDone(note, ["sumo_squat"], NOW);
    expect(Object.keys(JSON.parse(note.text()) as object).sort()).toEqual(["squat", "sumo_squat"]);
    const edges = JSON.stringify({ squat: NOW - USED_FOR_MS + 1, plank: NOW - USED_FOR_MS, sumo_squat: NOW + 86_400_000 });
    expect([...exercisesInUse([{ name: `exercises-done-${ME}.json`, text: edges }], NOW)].sort()).toEqual(["squat", "sumo_squat"]);
  });

  it("two workouts ended together both stand in the note, and the later time of the same exercise wins", async () => {
    const note = memory();
    await Promise.all([noteExercisesDone(note, ["squat"], NOW - 5_000), noteExercisesDone(note, ["plank", "squat"], NOW - 10_000)]);
    expect(JSON.parse(note.text())).toEqual({ squat: NOW - 5_000, plank: NOW - 10_000 });
  });

  it("a note that cannot be read starts again; anything that is not an exercise's id is never kept in it", async () => {
    const note = memory("{ broken");
    await noteExercisesDone(note, ["squat", "../library", "Squat", ""], NOW);
    expect(JSON.parse(note.text())).toEqual({ squat: NOW });
  });

  it("the coach's note of camera sets done (53j), from before this job too: 90 days, its phone place lines left out", async () => {
    const note = memory();
    const howTos = createHowTos(note);
    await howTos.ready;
    howTos.done("squat", WORKOUT_ID, NOW - 10 * 86_400_000);
    howTos.done("squat/phone", WORKOUT_ID, NOW - 10 * 86_400_000);
    howTos.done("plank", WORKOUT_ID, NOW - USED_FOR_MS - 1);
    await settled();
    await settled();
    expect(Object.keys(JSON.parse(note.text()) as object).sort()).toEqual(["plank", "squat", "squat/phone"]);
    expect([...exercisesInUse([{ name: `workout-how-tos-${ME}.json`, text: note.text() }], NOW)]).toEqual(["squat"]);
  });

  it("a file that cannot be read keeps nothing by itself, and every other file still keeps its own", () => {
    const used = exercisesInUse(
      [
        { name: `my-workout-${ME}.json`, text: "{ broken" },
        { name: `saved-workouts-${ME}.json`, text: "" },
        { name: `workout-now-${ME}.json`, text: "null" },
        { name: `workouts-${ME}.json`, text: "[1,2,3]" },
        { name: `exercises-done-${ME}.json`, text: "[]" },
        { name: `my-workout-${THEM}.json`, text: JSON.stringify({ v: 2, name: "", items: [{ id: "plank", plan: null }], from: null, base: null }) },
      ],
      NOW,
    );
    expect([...used]).toEqual(["plank"]);
  });

  it("two Library copies on one phone (the live channel's and a beta tester's) naming other files for one exercise: both copies' files are kept", () => {
    const live = libraryOf(["kettlebell_goblet_squat", "sumo_squat"]);
    const beta = libraryOf(["kettlebell_goblet_squat", "sumo_squat"], (e) => (e.id === "kettlebell_goblet_squat" ? { ...e, clip: { ...(e.clip as object), file: file("e", "mp4") } } : e));
    const keep = mediaOfExercises([filesOf(live), filesOf(beta)], new Set(["kettlebell_goblet_squat"]));
    const liveClip = live.exercises.find((e) => e.id === "kettlebell_goblet_squat")?.clip?.file;
    expect(liveClip).toBeDefined();
    expect(keep.has(liveClip ?? "")).toBe(true);
    expect(keep.has(file("e", "mp4"))).toBe(true);
    const sumo = live.exercises.find((e) => e.id === "sumo_squat");
    if (sumo === undefined) throw new Error("no sumo squat");
    expect(exerciseMedia(sumo).some((f) => keep.has(f))).toBe(false);
  });

  it("each time the app opens for the person, dates 90 days old leave the note, even with no workout since; one ahead of the clock is taken as now", async () => {
    const note = memory(JSON.stringify({ squat: NOW - USED_FOR_MS, plank: NOW - USED_FOR_MS + 1, sumo_squat: NOW + 30 * 86_400_000 }));
    await pruneExercisesDone(note, NOW);
    expect(JSON.parse(note.text())).toEqual({ plank: NOW - USED_FOR_MS + 1, sumo_squat: NOW });
    // The date taken as now goes 90 days on, as any other.
    await pruneExercisesDone(note, NOW + USED_FOR_MS);
    expect(JSON.parse(note.text())).toEqual({});
  });

  it("a note with nothing to remove is not written again, and nobody's note is made where there is none", async () => {
    let writes = 0;
    const kept = JSON.stringify({ squat: NOW - 1000 });
    const note = { read: () => Promise.resolve(kept), write: () => ((writes += 1), Promise.resolve()) };
    await pruneExercisesDone(note, NOW);
    const none = { read: () => Promise.resolve(null), write: () => ((writes += 1), Promise.resolve()) };
    await pruneExercisesDone(none, NOW);
    expect(writes).toBe(0);
  });

  it("the app opened on a workout that ended as it closed: its exercises are noted as done then", async () => {
    const run = startRun({ workoutId: WORKOUT_ID, name: "Legs", now: NOW, timeZone: "UTC", exercises: [goblet] });
    if (run === null) throw new Error("no run");
    const ended = press(run, { kind: "main" }, NOW + 30_000);
    if (ended.kind !== "on" || ended.run.phase !== "done") throw new Error("not ended");
    const done: { exercises: readonly string[]; at: number }[] = [];
    const store = createRunStore({
      file: memory(JSON.stringify(ended.run)),
      waiting: workoutWaiting(memory(), () => Promise.resolve({ kind: "later" as const })),
      platform: "android",
      appVersion: "1",
      clock: () => NOW + 60_000,
      exercisesDone: (exercises, at) => done.push({ exercises, at }),
    });
    await store.ready;
    expect(done).toEqual([{ exercises: ["kettlebell_goblet_squat"], at: NOW + 60_000 }]);
  });

  it("only a person's own files that keep exercises are read: never the Library, a figure, or another note", () => {
    const names = [
      `library-${ME}.json`,
      `figure-${ME}.txt`,
      `own-sets-${ME}.json`,
      `workout-effort-${ME}.json`,
      `workout-sounds-${ME}.json`,
      `camera-told-${ME}.json`,
      `my-workout-${ME}.json.bak`,
      "my-workout-.json",
    ];
    expect(names.filter(keepsExercises)).toEqual([]);
    const read = [`my-workout-${ME}.json`, `saved-workouts-${ME}.json`, `saved-changes-${ME}.json`, `workout-now-${ME}.json`, `workouts-${ME}.json`, `exercises-done-${ME}.json`, `workout-how-tos-${ME}.json`, `workout-now-${ME}.json.next`];
    expect(read.filter(keepsExercises)).toEqual(read);
    // A file not read keeps nothing, whatever it holds.
    expect([...exercisesInUse([{ name: `own-sets-${ME}.json`, text: JSON.stringify({ exercises: [{ exercise: "squat" }] }) }], NOW)]).toEqual([]);
  });
});
