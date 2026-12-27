import { describe, expect, it } from "vitest";
import { exerciseVoiceOf, type ExerciseVoice, type PhoneLibraryEntry } from "@app/shared";
import { readFiles, readHeard } from "../../../packages/movement/scripts/voiceLines";
import { CAMERA_EXERCISES, cameraFor } from "../src/camera/cameraExercises";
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
// camera job gives.
//
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: a member opens an exercise whose page is half made (no picture, no clip,
// another exercise's camera) because the waiting list let it through. That comes first.

/** Kd's own rulings: the camera does not count these, so their page opens none. */
const COUNTED_BY_HAND = new Set(["lying_ez_bar_triceps_extension"]); // rulings/2026-12-12-54m-ii.md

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

const LIBRARY = realLibrary();
const FILES = readFiles().exercises;
const heard = readHeard();
if (heard === null) throw new Error("nothing recorded");
const freeMovements = new Set(LIBRARY.filter((e) => e.starter).map((e) => FILES.find((f) => f.id === e.id)?.movement));
const waiting = new Set(WAITING_FOR_PAGE);

function hasOf(file: (typeof FILES)[number]): Has {
  const page = LIBRARY.find((e) => e.id === file.id);
  return {
    page,
    waiting: waiting.has(file.id),
    carried: COUNTED_BY_HAND.has(file.id) || CAMERA_EXERCISES.some((e) => e.camera?.id === file.id),
    opens: COUNTED_BY_HAND.has(file.id) || (page !== undefined && cameraFor(file.id, page.set.measuredIn)?.camera?.id === file.id),
    voice: heard === null ? null : exerciseVoiceOf(heard, file.id, file.cue?.words ?? null),
    reportWords: RANGE_WORDS[file.movement] !== undefined,
    free: freeMovements.has(file.movement) || FREE_EXERCISE[file.movement] !== undefined,
  };
}

const inclineFly = FILES.find((f) => f.id === "incline_dumbbell_chest_fly");
if (inclineFly === undefined) throw new Error("the incline fly's camera file is gone");
const whole = hasOf(inclineFly);
const page = whole.page;
if (page === undefined || whole.voice === null) throw new Error("the incline fly's page or voice is gone");
/** The incline fly as its camera job would leave it: every part that job gives, no page, named as waiting. */
const waits: Has = { ...whole, page: undefined, opens: false, waiting: true };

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

  it("a camera file with no page that nobody named as waiting is red: a page lost by mistake is never taken for a wait", () => {
    expect(missingOf({ ...whole, page: undefined, opens: false })[0]).toContain("no Library page");
    expect(missingOf({ ...whole, page: undefined, opens: false })[0]).toContain("not named as waiting");
  });

  it("no page opens the camera of an exercise that waits: its line in CAMERA_EXERCISES names no Library exercise", () => {
    for (const id of WAITING_FOR_PAGE) {
      expect(CAMERA_EXERCISES.filter((e) => e.camera?.id === id && e.libraryId !== null).map((e) => e.key), id).toEqual([]);
      expect(cameraFor(id, "reps"), id).toBeNull();
      expect(cameraFor(id, "time"), id).toBeNull();
    }
  });
});

describe("every finished camera exercise has every part a member meets", () => {
  it("each camera file on the disk, with the parts it lacks", () => {
    expect(FILES.length).toBeGreaterThanOrEqual(77);
    expect(FILES.flatMap((f) => missingOf(hasOf(f)).map((what) => `${f.id}: ${what}`))).toEqual([]);
  });

  it("an exercise is counted by hand only by a ruling: each named here has a page and a camera file, and no camera opens for it", () => {
    for (const id of COUNTED_BY_HAND) {
      const itsPage = LIBRARY.find((e) => e.id === id);
      expect(FILES.some((f) => f.id === id), id).toBe(true);
      expect(itsPage, id).toBeDefined();
      expect(cameraFor(id, itsPage?.set.measuredIn ?? "reps"), id).toBeNull();
    }
  });
});

describe("the exercises waiting for their page", () => {
  it("each is a camera file on the disk, named once", () => {
    expect(WAITING_FOR_PAGE.filter((id) => !FILES.some((f) => f.id === id))).toEqual([]);
    expect(new Set(WAITING_FOR_PAGE).size).toBe(WAITING_FOR_PAGE.length);
  });

  it("the free exercise chosen for a movement is one of its own: it waits for its page, and that page, once made, is the starter", () => {
    for (const [movement, id] of Object.entries(FREE_EXERCISE)) {
      expect(FILES.find((f) => f.id === id)?.movement, id).toBe(movement);
      const itsPage = LIBRARY.find((e) => e.id === id);
      if (itsPage === undefined) expect(WAITING_FOR_PAGE, id).toContain(id);
      else expect(itsPage.starter, id).toBe(true);
    }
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
    ["its name is not recorded", { ...whole, voice: { ...whole.voice, name: null } }],
    ["how to do it is not recorded", { ...whole, voice: { ...whole.voice, howTo: null } }],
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
    ["its name is not recorded", { ...waits, voice: { ...whole.voice, name: null } }],
    ["how to do it is not recorded", { ...waits, voice: { ...whole.voice, howTo: null } }],
    ["no words for how far a rep went", { ...waits, reportWords: false }],
    ["no exercise of its movement is marked for the free plan", { ...waits, free: false }],
  ])("waiting for its page: %s", (what, has) => {
    const missing = missingOf(has);
    expect(missing).toHaveLength(1);
    expect(missing[0]).toContain(what);
  });
});
