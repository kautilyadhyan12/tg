import { describe, expect, it } from "vitest";
import { exerciseVoiceOf, type ExerciseVoice, type PhoneLibraryEntry } from "@app/shared";
import { readFiles, readHeard } from "../../../packages/movement/scripts/voiceLines";
import { CAMERA_EXERCISES, cameraFor, type CameraExercise } from "../src/camera/cameraExercises";
import { RANGE_WORDS } from "../src/screens/workout/formReport";
import { realLibrary } from "./realLibrary";
import { FREE_EXERCISE, WAITING_FOR_PAGE } from "./waitingForPage";

// What every finished camera exercise has (spec Part 2 §12.4, the list of that name; Kd, 2026-12-27,
// `rulings/2026-12-27-exercise-list.md`). It starts from the camera files on the disk, never from a list kept by hand: a camera
// file added without its Library page, its pictures, its voice, its report's words or its movement's free exercise is red here,
// each missing part named. A job that gives exercises something new adds it here and to that list.
//
// Since 2026-12-28 (Kd, `rulings/2026-12-28-camera-and-page-jobs.md`) a camera job leaves the page, the pictures and the clip
// to a page job: its exercises are named in `waitingForPage.ts`, and until their page is made they must have every part the
// camera job gives. Every rule here reads a `World`, so each is tried on states of the files that are not today's.
//
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: a member opens an exercise whose page is half made (no picture, no clip,
// another exercise's camera) because the waiting list let it through. That comes first.

/** Kd's own rulings: the camera does not count these, so their page opens none. */
const COUNTED_BY_HAND = new Set(["lying_ez_bar_triceps_extension"]); // rulings/2026-12-12-54m-ii.md

/** In Try the camera alone since before 2026-12-28, with no camera file and no page: the plain lunge, sit-up and hip thrust,
 *  whose Library exercises have camera files of their own, and the L-sit. None of the four waits for a page. */
const TRY_THE_CAMERA_ALONE = new Set(["lunge", "sit-up", "hip-thrust", "l-sit"]);

type CameraFile = ReturnType<typeof readFiles>["exercises"][number];

/** Everything the check reads. */
interface World {
  readonly files: readonly CameraFile[];
  readonly library: readonly PhoneLibraryEntry[];
  readonly lines: readonly CameraExercise[];
  readonly waiting: readonly string[];
  readonly free: Readonly<Record<string, string>>;
  readonly byHand: ReadonlySet<string>;
}

interface Has {
  readonly page: PhoneLibraryEntry | undefined;
  /** A camera job named it as waiting for its page (`waitingForPage.ts`). */
  readonly waiting: boolean;
  /** The app carries its camera file, or Kd ruled it counted by hand. */
  readonly carried: boolean;
  /** The page's Start opens this exercise's own camera file, or Kd ruled it counted by hand. */
  readonly opens: boolean;
  readonly voice: ExerciseVoice | null;
  /** The report can say how far its reps went. */
  readonly reportWords: boolean;
  /** One exercise of its movement is counted on the free plan, or is chosen to be once its page is made. */
  readonly free: boolean;
}

/** The parts an exercise lacks, each with what to do. One that waits for its page owes what its camera job gives; any other
 *  owes every part. A page, once there, ends the wait: the exercise is then held to every part. */
function missingOf(has: Has): string[] {
  const fromTheCameraJob: readonly (readonly [boolean, string])[] = [
    [has.voice?.name != null, "its name is not recorded for the coach"],
    [has.voice?.howTo != null, "how to do it is not recorded for the coach"],
    [has.reportWords, "no words for how far a rep went in the form report (RANGE_WORDS)"],
    [has.free, "no exercise of its movement is marked for the free plan (starter), and none is chosen for it (FREE_EXERCISE)"],
  ];
  const parts: readonly (readonly [boolean, string])[] = has.waiting
    ? [
        [has.page === undefined, "its Library page is made: take it off the waiting list (test/waitingForPage.ts)"],
        [has.carried, "the app does not carry its camera file (CAMERA_EXERCISES)"],
        ...fromTheCameraJob,
      ]
    : [
        [has.page !== undefined, "no Library page (packages/shared/library/exercises), and it is not named as waiting for one (test/waitingForPage.ts)"],
        [has.page?.picture != null, "no picture on its page"],
        [has.page?.clip != null, "no clip on its page"],
        [has.page?.tracked != null, "no picture with the body's lines, for the question before the camera"],
        [has.opens, "its page does not open its own camera file (CAMERA_EXERCISES)"],
        ...fromTheCameraJob,
      ];
  return parts.filter(([there]) => !there).map(([, what]) => what);
}

const heard = readHeard();
if (heard === null) throw new Error("nothing recorded");

/** The camera's line for a Library exercise, as the app's `cameraFor` finds it, in any world's lines. */
const lineFor = (lines: readonly CameraExercise[], libraryId: string, measuredIn: string): CameraExercise | null =>
  lines.find((e) => e.libraryId === libraryId && e.measuredIn === measuredIn) ?? null;

function hasOf(file: CameraFile, w: World): Has {
  const page = w.library.find((e) => e.id === file.id);
  const free = w.library.some((e) => e.starter && w.files.find((f) => f.id === e.id)?.movement === file.movement);
  return {
    page,
    waiting: w.waiting.includes(file.id),
    carried: w.byHand.has(file.id) || w.lines.some((e) => e.camera?.id === file.id),
    opens: w.byHand.has(file.id) || (page !== undefined && lineFor(w.lines, file.id, page.set.measuredIn)?.camera?.id === file.id),
    voice: heard === null ? null : exerciseVoiceOf(heard, file.id, file.cue?.words ?? null),
    reportWords: RANGE_WORDS[file.movement] !== undefined,
    free: free || w.free[file.movement] !== undefined,
  };
}

/** What is wrong with the waiting list, the free exercises chosen and the rulings of "by hand", against the files. */
function listFaults(w: World): string[] {
  const out: string[] = [];
  const noFile = w.lines.filter((e) => e.camera === null);
  w.waiting.forEach((name, i) => {
    const isFile = w.files.some((f) => f.id === name);
    const line = noFile.find((e) => e.key === name);
    if (w.waiting.indexOf(name) !== i) out.push(`${name}: named as waiting twice`);
    if (!isFile && line === undefined) out.push(`${name}: named as waiting, and it is neither a camera file nor a line of CAMERA_EXERCISES that has none`);
    if (isFile && w.lines.some((e) => e.camera?.id === name && e.libraryId !== null)) out.push(`${name}: its line in CAMERA_EXERCISES names a Library exercise while it waits (libraryId: null until its page job)`);
    if (!isFile && line !== undefined && line.libraryId !== null) out.push(`${name}: its line is joined to a Library page: take it off the waiting list (test/waitingForPage.ts)`);
  });
  for (const e of noFile) {
    if (e.libraryId === null && !TRY_THE_CAMERA_ALONE.has(e.key) && !w.waiting.includes(e.key)) out.push(`${e.key}: a line with no camera file and no page, and it is not named as waiting for one (test/waitingForPage.ts)`);
  }
  for (const [movement, id] of Object.entries(w.free)) {
    const page = w.library.find((e) => e.id === id);
    if (w.files.find((f) => f.id === id)?.movement !== movement) out.push(`${id}: chosen as the free exercise of ${movement}, and it is not an exercise of that movement`);
    if (page === undefined && !w.waiting.includes(id)) out.push(`${id}: chosen as the free exercise of ${movement}, with no page, and not named as waiting for one`);
    if (page !== undefined && !page.starter) out.push(`${id}: chosen as the free exercise of ${movement}, and its page is not marked starter`);
    for (const other of w.library) {
      if (other.starter && other.id !== id && w.files.find((f) => f.id === other.id)?.movement === movement) out.push(`${other.id}: marked starter, and the free exercise chosen for ${movement} is ${id}`);
    }
  }
  for (const id of w.byHand) {
    const page = w.library.find((e) => e.id === id);
    if (!w.files.some((f) => f.id === id)) out.push(`${id}: ruled counted by hand, and it has no camera file`);
    if (lineFor(w.lines, id, page?.set.measuredIn ?? "reps") !== null) out.push(`${id}: ruled counted by hand, and a camera opens for it`);
  }
  return out;
}

/** Every fault of a world: each camera file with the parts it lacks, then the lists. */
const faultsOf = (w: World): string[] => [...w.files.flatMap((f) => missingOf(hasOf(f, w)).map((what) => `${f.id}: ${what}`)), ...listFaults(w)];

const LIBRARY = realLibrary();
const FILES = readFiles().exercises;
const REAL: World = { files: FILES, library: LIBRARY, lines: CAMERA_EXERCISES, waiting: WAITING_FOR_PAGE, free: FREE_EXERCISE, byHand: COUNTED_BY_HAND };

// Two real exercises of one movement to try the rules on: the incline fly is the chest fly's starter, the decline fly is not.
const INCLINE = "incline_dumbbell_chest_fly";
const DECLINE = "decline_dumbbell_chest_fly";
const inclineFly = FILES.find((f) => f.id === INCLINE);
if (inclineFly === undefined) throw new Error("the incline fly's camera file is gone");
const FLY = inclineFly.movement;
const whole = hasOf(inclineFly, REAL);
const page = whole.page;
const voice = whole.voice;
if (page === undefined || voice === null) throw new Error("the incline fly's page or voice is gone");
/** The incline fly as its camera job would leave it: every part that job gives, no page, named as waiting. */
const waits: Has = { ...whole, page: undefined, opens: false, waiting: true };

const without = (w: World, id: string): World => ({ ...w, library: w.library.filter((e) => e.id !== id) });
const unjoined = (w: World, id: string): World => ({ ...w, lines: w.lines.map((e) => (e.camera?.id === id ? { ...e, libraryId: null } : e)) });
const named = (w: World, name: string): World => ({ ...w, waiting: [...w.waiting, name] });
/** The files as a camera job leaves an exercise: no page, its line naming no Library exercise, named as waiting. */
const left = (w: World, id: string): World => named(unjoined(without(w, id), id), id);

describe("THE WORST THING: the waiting list lets a half-made page reach a member", () => {
  it("an exercise named as waiting that has a page is told to come off the list, whatever its page lacks", () => {
    expect(missingOf({ ...whole, waiting: true })).toEqual(["its Library page is made: take it off the waiting list (test/waitingForPage.ts)"]);
    expect(missingOf({ ...whole, waiting: true, page: { ...page, picture: null, clip: null } })[0]).toContain("take it off the waiting list");
  });

  it("off the list, the same page is held to every part: nothing it lacks is let through", () => {
    expect(missingOf({ ...whole, page: { ...page, picture: null, clip: null, tracked: null }, opens: false })).toEqual([
      "no picture on its page",
      "no clip on its page",
      "no picture with the body's lines, for the question before the camera",
      "its page does not open its own camera file (CAMERA_EXERCISES)",
    ]);
  });

  it("on the real files, a page taken away that nobody named as waiting is red: a page lost by mistake is never taken for a wait", () => {
    expect(faultsOf(without(REAL, DECLINE))).toEqual([
      `${DECLINE}: no Library page (packages/shared/library/exercises), and it is not named as waiting for one (test/waitingForPage.ts)`,
      `${DECLINE}: no picture on its page`,
      `${DECLINE}: no clip on its page`,
      `${DECLINE}: no picture with the body's lines, for the question before the camera`,
      `${DECLINE}: its page does not open its own camera file (CAMERA_EXERCISES)`,
    ]);
  });

  it("named as waiting while its line in the app still names a Library exercise: red, since a page could open its camera", () => {
    expect(faultsOf(named(without(REAL, DECLINE), DECLINE))).toEqual([`${DECLINE}: its line in CAMERA_EXERCISES names a Library exercise while it waits (libraryId: null until its page job)`]);
  });

  it("as a camera job leaves it (no page, its line naming no Library exercise, named as waiting), nothing is wrong", () => {
    expect(faultsOf(left(REAL, DECLINE))).toEqual([]);
  });

  it("its page made while it is still named as waiting: red, so the list is always what is true", () => {
    expect(faultsOf(named(REAL, DECLINE))).toEqual([
      `${DECLINE}: its Library page is made: take it off the waiting list (test/waitingForPage.ts)`,
      `${DECLINE}: its line in CAMERA_EXERCISES names a Library exercise while it waits (libraryId: null until its page job)`,
    ]);
  });

  it("no page opens the camera of an exercise that waits today", () => {
    for (const id of WAITING_FOR_PAGE) {
      expect(cameraFor(id, "reps"), id).toBeNull();
      expect(cameraFor(id, "time"), id).toBeNull();
    }
  });
});

describe("every finished camera exercise has every part a member meets", () => {
  it("each camera file on the disk, with the parts it lacks, and the lists held to the files", () => {
    expect(FILES.length).toBeGreaterThanOrEqual(77);
    expect(faultsOf(REAL)).toEqual([]);
  });

  it("the check finds a Library exercise's camera line as the app does", () => {
    for (const e of LIBRARY) for (const measuredIn of ["reps", "time"]) expect(lineFor(CAMERA_EXERCISES, e.id, measuredIn), e.id).toBe(cameraFor(e.id, measuredIn));
  });
});

describe("the waiting list, held to the files", () => {
  it("a name that is no camera file and no line without one, and a name given twice, are red", () => {
    expect(faultsOf(named(REAL, "no_such_exercise"))).toEqual(["no_such_exercise: named as waiting, and it is neither a camera file nor a line of CAMERA_EXERCISES that has none"]);
    expect(faultsOf(named(left(REAL, DECLINE), DECLINE))).toEqual([`${DECLINE}: named as waiting twice`]);
  });

  const lSit = CAMERA_EXERCISES.find((e) => e.key === "l-sit");
  if (lSit === undefined) throw new Error("the L-sit's line is gone");
  /** A hold a camera job brings: a line with no camera file and no page. */
  const withHold = (libraryId: string | null): World => ({ ...REAL, lines: [...REAL.lines, { ...lSit, key: "tuck-l-sit", name: "Tuck L-sit", libraryId }] });

  it("a hold, which has no camera file, waits by its line's key: red until it is named, and red once its line is joined to a page", () => {
    expect(faultsOf(withHold(null))).toEqual(["tuck-l-sit: a line with no camera file and no page, and it is not named as waiting for one (test/waitingForPage.ts)"]);
    expect(faultsOf(named(withHold(null), "tuck-l-sit"))).toEqual([]);
    expect(faultsOf(named(withHold("plank"), "tuck-l-sit"))).toEqual(["tuck-l-sit: its line is joined to a Library page: take it off the waiting list (test/waitingForPage.ts)"]);
  });

  it("an exercise Kd rules counted by hand waits with no page and no line in the app; not named, its missing page is red", () => {
    const ruled: World = { ...without(REAL, DECLINE), lines: REAL.lines.filter((e) => e.camera?.id !== DECLINE), byHand: new Set([...COUNTED_BY_HAND, DECLINE]) };
    expect(faultsOf(named(ruled, DECLINE))).toEqual([]);
    expect(faultsOf(ruled)[0]).toBe(`${DECLINE}: no Library page (packages/shared/library/exercises), and it is not named as waiting for one (test/waitingForPage.ts)`);
  });

  it("an exercise is counted by hand only by a ruling: each has a camera file, and no camera opens for it", () => {
    expect(faultsOf({ ...REAL, byHand: new Set([...COUNTED_BY_HAND, DECLINE]) })).toEqual([`${DECLINE}: ruled counted by hand, and a camera opens for it`]);
    expect(faultsOf({ ...REAL, byHand: new Set([...COUNTED_BY_HAND, "no_such_exercise"]) })).toEqual(["no_such_exercise: ruled counted by hand, and it has no camera file"]);
  });
});

describe("the free exercise a camera job chooses for the movement it brings", () => {
  /** The chest fly as a camera job would bring it: its starter's page not made yet. */
  const brought = left(REAL, INCLINE);
  const chosen: World = { ...brought, free: { ...REAL.free, [FLY]: INCLINE } };
  const marked = (w: World, id: string): World => ({ ...w, library: w.library.map((e) => (e.id === id ? { ...e, starter: true } : e)) });

  it("a movement with no starter and none chosen is red for each of its exercises; chosen, nothing is wrong", () => {
    expect(faultsOf(brought)).toEqual([INCLINE, DECLINE].sort().map((id) => `${id}: no exercise of its movement is marked for the free plan (starter), and none is chosen for it (FREE_EXERCISE)`));
    expect(faultsOf(chosen)).toEqual([]);
  });

  it("the page job marks another exercise of the movement: red, by both names", () => {
    expect(faultsOf(marked(chosen, DECLINE))).toEqual([`${DECLINE}: marked starter, and the free exercise chosen for ${FLY} is ${INCLINE}`]);
  });

  it("the chosen exercise's page is made and not marked: red", () => {
    const unmarked: World = { ...REAL, library: REAL.library.map((e) => (e.id === INCLINE ? { ...e, starter: false } : e)), free: { ...REAL.free, [FLY]: INCLINE } };
    expect(faultsOf(unmarked)).toEqual([`${INCLINE}: chosen as the free exercise of ${FLY}, and its page is not marked starter`]);
    expect(faultsOf({ ...REAL, free: { ...REAL.free, [FLY]: INCLINE } })).toEqual([]);
  });

  it("the chosen exercise has no page and is not named as waiting, or is of another movement: red", () => {
    expect(faultsOf({ ...unjoined(without(REAL, INCLINE), INCLINE), free: { ...REAL.free, [FLY]: INCLINE } })).toContain(`${INCLINE}: chosen as the free exercise of ${FLY}, with no page, and not named as waiting for one`);
    expect(faultsOf({ ...REAL, free: { ...REAL.free, "no-such-movement": INCLINE } })).toEqual([`${INCLINE}: chosen as the free exercise of no-such-movement, and it is not an exercise of that movement`]);
  });
});

describe("each part, taken away, is the one named", () => {
  it("whole, it lacks nothing", () => {
    expect(missingOf(whole)).toEqual([]);
  });

  it.each<readonly [string, Has]>([
    ["no picture on its page", { ...whole, page: { ...page, picture: null } }],
    ["no clip on its page", { ...whole, page: { ...page, clip: null } }],
    ["no picture with the body's lines", { ...whole, page: { ...page, tracked: null } }],
    ["its page does not open its own camera file", { ...whole, opens: false }],
    ["its name is not recorded", { ...whole, voice: { ...voice, name: null } }],
    ["how to do it is not recorded", { ...whole, voice: { ...voice, howTo: null } }],
    ["no words for how far a rep went", { ...whole, reportWords: false }],
    ["no exercise of its movement is marked for the free plan", { ...whole, free: false }],
  ])("%s", (what, has) => {
    const missing = missingOf(has);
    expect(missing).toHaveLength(1);
    expect(missing[0]).toContain(what);
  });

  it("waiting for its page with every part its camera job gives, it lacks nothing", () => {
    expect(missingOf(waits)).toEqual([]);
  });

  it.each<readonly [string, Has]>([
    ["the app does not carry its camera file", { ...waits, carried: false }],
    ["its name is not recorded", { ...waits, voice: { ...voice, name: null } }],
    ["how to do it is not recorded", { ...waits, voice: { ...voice, howTo: null } }],
    ["no words for how far a rep went", { ...waits, reportWords: false }],
    ["no exercise of its movement is marked for the free plan", { ...waits, free: false }],
  ])("waiting for its page: %s", (what, has) => {
    const missing = missingOf(has);
    expect(missing).toHaveLength(1);
    expect(missing[0]).toContain(what);
  });
});
