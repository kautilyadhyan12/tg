import { describe, expect, it } from "vitest";
import { exerciseVoiceOf, type ExerciseVoice, type PhoneLibraryEntry } from "@app/shared";
import { readFiles, readHeard } from "../../../packages/movement/scripts/voiceLines";
import { cameraFor } from "../src/camera/cameraExercises";
import { RANGE_WORDS } from "../src/screens/workout/formReport";
import { realLibrary } from "./realLibrary";

// What every finished camera exercise has (spec Part 2 §12.4, the list of that name; Kd, 2026-12-27,
// `rulings/2026-12-27-exercise-list.md`). It starts from the camera files on the disk, never from a list kept by hand: a camera
// file added without its Library page, its pictures, its voice, its report's words or its movement's free exercise is red here,
// each missing part named. A job that gives exercises something new adds it here and to that list.

/** Kd's own rulings: the camera does not count these, so their page opens none. */
const COUNTED_BY_HAND = new Set(["lying_ez_bar_triceps_extension"]); // rulings/2026-12-12-54m-ii.md

interface Has {
  readonly page: PhoneLibraryEntry | undefined;
  /** The page's Start opens this exercise's own camera file, or Kd ruled it counted by hand. */
  readonly opens: boolean;
  readonly voice: ExerciseVoice | null;
  /** The report can say how far its reps went. */
  readonly reportWords: boolean;
  /** One exercise of its movement is counted on the free plan. */
  readonly free: boolean;
}

/** The parts an exercise lacks, each with what to do. */
function missingOf(has: Has): string[] {
  const parts: readonly (readonly [boolean, string])[] = [
    [has.page !== undefined, "no Library page (packages/shared/library/exercises)"],
    [has.page?.picture != null, "no picture on its page"],
    [has.page?.clip != null, "no clip on its page"],
    [has.page?.tracked != null, "no picture with the body's lines, for the question before the camera"],
    [has.opens, "its page does not open its own camera file (CAMERA_EXERCISES)"],
    [has.voice?.name != null, "its name is not recorded for the coach"],
    [has.voice?.howTo != null, "how to do it is not recorded for the coach"],
    [has.reportWords, "no words for how far a rep went in the form report (RANGE_WORDS)"],
    [has.free, "no exercise of its movement is marked for the free plan (starter)"],
  ];
  return parts.filter(([there]) => !there).map(([, what]) => what);
}

const LIBRARY = realLibrary();
const FILES = readFiles().exercises;
const heard = readHeard();
if (heard === null) throw new Error("nothing recorded");
const freeMovements = new Set(LIBRARY.filter((e) => e.starter).map((e) => FILES.find((f) => f.id === e.id)?.movement));

function hasOf(file: (typeof FILES)[number]): Has {
  const page = LIBRARY.find((e) => e.id === file.id);
  return {
    page,
    opens: COUNTED_BY_HAND.has(file.id) || (page !== undefined && cameraFor(file.id, page.set.measuredIn)?.camera?.id === file.id),
    voice: heard === null ? null : exerciseVoiceOf(heard, file.id, file.cue?.words ?? null),
    reportWords: RANGE_WORDS[file.movement] !== undefined,
    free: freeMovements.has(file.movement),
  };
}

describe("every finished camera exercise has every part a member meets", () => {
  it("each camera file on the disk, with the parts it lacks", () => {
    expect(FILES.length).toBeGreaterThanOrEqual(77);
    expect(FILES.flatMap((f) => missingOf(hasOf(f)).map((what) => `${f.id}: ${what}`))).toEqual([]);
  });

  it("an exercise is counted by hand only by a ruling: each named here has a page and a camera file, and no camera opens for it", () => {
    for (const id of COUNTED_BY_HAND) {
      const page = LIBRARY.find((e) => e.id === id);
      expect(FILES.some((f) => f.id === id), id).toBe(true);
      expect(page, id).toBeDefined();
      expect(cameraFor(id, page?.set.measuredIn ?? "reps"), id).toBeNull();
    }
  });
});

describe("each part, taken away, is the one named", () => {
  const file = FILES.find((f) => f.id === "incline_dumbbell_chest_fly");
  if (file === undefined) throw new Error("the incline fly's camera file is gone");
  const whole = hasOf(file);
  const page = whole.page;
  if (page === undefined || whole.voice === null) throw new Error("the incline fly's page or voice is gone");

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

  it("a camera file with no Library page at all is told so first", () => {
    expect(missingOf({ ...whole, page: undefined, opens: false })[0]).toContain("no Library page");
  });
});
