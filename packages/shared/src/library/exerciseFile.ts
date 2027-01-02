// One exercise's file, the Library's part (spec Part 2 §13.2, job 60a), and the table of the
// Compendium of Physical Activities that an exercise's energy is read from. A file is outside
// input: it crosses into the app through these schemas and nothing else. Every object is strict,
// so a misspelt fact ("equipmnt") is refused, never quietly ignored.
import { z } from "zod";
import { KEYPOINT_COUNT } from "../pose.js";
import {
  EXERCISE_EQUIPMENT,
  EXERCISE_KINDS,
  EXERCISE_LEVELS,
  EXERCISE_MUSCLES,
  EXERCISE_STATUSES,
  SET_WEIGHTS,
} from "./words.js";

/** An id word: lower case, words joined by "_". It is the file's name and is never changed. */
export const exerciseIdSchema = z
  .string()
  .regex(/^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/, { message: "an id is lower case words joined by _ (e.g. barbell_curl)" })
  .max(60);

/** A whole sentence: a capital letter or a digit first, a full stop (or ! ?) last. */
const sentence = (max: number) =>
  z
    .string()
    .max(max)
    .regex(/^[A-Z0-9].*[.!?]$/s, { message: "a whole sentence: a capital letter first and a full stop last" })
    .refine((s) => s === s.trim() && !/\s{2}/.test(s), { message: "no spaces at either end, and no double spaces" });

const nameSchema = z
  .string()
  .min(2)
  .max(60)
  .regex(/^[A-Z0-9]/, { message: "a name starts with a capital letter" })
  .refine((s) => s === s.trim() && !/\s{2}/.test(s), { message: "no spaces at either end, and no double spaces" });

const mistakeSchema = z.object({ id: exerciseIdSchema, says: sentence(200) }).strict();

/** The words a person reads, in one language. */
const exerciseTextSchema = z
  .object({
    name: nameSchema,
    /** For search: "Press-up" finds Push-up. */
    otherNames: z.array(nameSchema).max(8),
    about: sentence(400).pipe(z.string().min(20)),
    steps: z.array(sentence(220)).min(3).max(10),
    /** Once its camera data lists them, that list is the one shown (spec §13.3). At most 20, the most a copy of the app
     *  already installed reads (a page with more would vanish from it), though a camera file may name 24. */
    mistakes: z.array(mistakeSchema).min(2).max(20),
    /** Safety lines, as strong as the source says them; never softened (CLAUDE.md §4). */
    cautions: z.array(sentence(200)).max(4),
  })
  .strict();

const muscleSchema = z.enum(EXERCISE_MUSCLES);
const weightSchema = z.enum(SET_WEIGHTS);
const setsSchema = z.number().int().min(1).max(10);

/** What a set is measured in, and the numbers offered when it is added to a workout. */
const setSchema = z.discriminatedUnion("measuredIn", [
  z
    .object({
      measuredIn: z.literal("reps"),
      weight: weightSchema,
      eachSide: z.boolean(),
      /** The legs (or arms) take turns within a set, so its number is both sides' together (65c): no one-rep max is estimated
       *  from it. Never with `eachSide`, whose number is one side's. */
      sidesTakeTurns: z.boolean().optional(),
      /** One hand does the whole set and the other the next (65g): the camera counts a one-handed swing or snatch only with the
       *  weight in the hand nearer the phone, so hands never change within a set. Its number is one hand's; never with the two above. */
      changeHandsEachSet: z.boolean().optional(),
      start: z.object({ sets: setsSchema, reps: z.number().int().min(1).max(100) }).strict(),
    })
    .strict(),
  z
    .object({
      measuredIn: z.literal("time"),
      weight: weightSchema,
      eachSide: z.boolean(),
      start: z.object({ sets: setsSchema, seconds: z.number().int().min(5).max(600) }).strict(),
    })
    .strict(),
]);

const sourceSchema = z
  .object({
    name: z.string().min(3).max(160),
    url: z.url({ protocol: /^https$/, message: "a source's address starts with https://" }),
  })
  .strict();

/** A picture's, a clip's or a voice clip's (53k) file on the server: its own sha256, so the name can only ever fetch those
 *  bytes, and a file swapped or broken on the way is refused by its name (job 62a). Nothing else may be asked for. */
export const libraryMediaFileSchema = z.string().regex(/^[0-9a-f]{64}\.(?:webp|mp4|m4a)$/, { message: "a picture, clip or voice clip is named by its sha256: 64 hex digits, then .webp, .mp4 or .m4a" });
export type LibraryMediaFile = z.infer<typeof libraryMediaFileSchema>;

const sideSchema = z.number().int().min(16).max(4096);

const colourSchema = z.string().regex(/^#[0-9A-F]{6}$/, { message: "a colour as #RRGGBB, capitals" });

/** Where a picture's or clip's floor meets its wall, at its sides (65a): the row it starts at, in the file as made, and the
 *  floor's colour. The phone runs the wall's colour (`ground`) round it above that line and the floor's below, so the room
 *  carries on to the screen's edges. A picture on one plain colour has none. */
export const exerciseFloorSchema = z.object({ at: z.number().int().min(1).max(4095), colour: colourSchema }).strict();
export type ExerciseFloor = z.infer<typeof exerciseFloorSchema>;

/** A picture's or clip's wall down each of its sides, from its top to its floor line (or its foot), as colours evenly
 *  spaced, the first of each its ground (65a): the phone draws each side's shading down that side, so a wall lighter part
 *  way down, or lit from one side, meets the screen's edges too. */
const wallSideSchema = z.array(colourSchema).min(2).max(17);
export const exerciseWallSchema = z.object({ left: wallSideSchema, right: wallSideSchema }).strict();
export type ExerciseWall = z.infer<typeof exerciseWallSchema>;

const webpFileSchema = z.string().regex(/^[0-9a-f]{64}\.webp$/, { message: "a picture is named by its sha256, then .webp" });

/** The same picture made small for the lists (53m-i): the Library's, My Workout's, the saved workouts' and the calendar's,
 *  where a list of 2000 exercises asked for every full picture is about 84 MB on a phone (measured 2026-12-18). Its long
 *  side `SMALL_PICTURE_SIDE`, its shape the picture's, so the picture's own ground, wall and floor are drawn round it. */
export const SMALL_PICTURE_SIDE = 432;
export const exerciseSmallPictureSchema = z
  .object({
    file: webpFileSchema,
    width: z.number().int().min(16).max(SMALL_PICTURE_SIDE),
    height: z.number().int().min(16).max(SMALL_PICTURE_SIDE),
    bytes: z.number().int().min(1).max(200_000),
  })
  .strict();
export type ExerciseSmallPicture = z.infer<typeof exerciseSmallPictureSchema>;

/** The exercise's still picture, made small from Kd's `final.png` by `tools/library-media.ts` (job 62a). `ground` is
 *  the colour round its edge, measured from the picture (since 65a its top's), so the phone runs it to the screen's edges. */
export const exercisePictureSchema = z
  .object({
    file: webpFileSchema,
    width: sideSchema,
    height: sideSchema,
    bytes: z.number().int().min(1).max(2_000_000),
    ground: colourSchema,
    wall: exerciseWallSchema.optional(),
    floor: exerciseFloorSchema.optional(),
    small: exerciseSmallPictureSchema.optional(),
  })
  .strict()
  .refine((p) => p.small === undefined || Math.abs(p.small.width / p.small.height - p.width / p.height) < 0.01, { message: "the small picture is the picture's own shape" });
export type ExercisePicture = z.infer<typeof exercisePictureSchema>;

/** Where the phone's own pose model sees one of the body's 33 points in the tracked picture, as shares of its width and
 *  height; null where the model is less than even sure of it, as the camera itself would not draw it. */
const shareSchema = z.number().min(0).max(1);
export const trackedPointSchema = z.tuple([shareSchema, shareSchema]).nullable();

/** The picture the camera's question shows (53m-i; Kd's drawing `docs/design/phone/pages/camera-question.webp`): one frame
 *  of the exercise's own clip at the movement's deepest moment, with no mark and no lines, and the body's 33 points read in that
 *  very frame by the phone's own model, so that the phone draws the camera's lines, joints and corners over it by the
 *  camera's own rules. `points` is null where the terminal, looking at them drawn, found they read wrong: the picture is
 *  shown with no lines. */
export const exerciseTrackedSchema = z
  .object({
    file: webpFileSchema,
    width: sideSchema,
    height: sideSchema,
    bytes: z.number().int().min(1).max(500_000),
    points: z.array(trackedPointSchema).length(KEYPOINT_COUNT).nullable(),
  })
  .strict();
export type ExerciseTracked = z.infer<typeof exerciseTrackedSchema>;

/** The exercise's clip, made small from Kd's `final.mp4` by the same command: no sound, H.264 (job 62a). */
export const exerciseClipSchema = z
  .object({
    file: z.string().regex(/^[0-9a-f]{64}\.mp4$/, { message: "a clip is named by its sha256, then .mp4" }),
    width: sideSchema,
    height: sideSchema,
    bytes: z.number().int().min(1).max(20_000_000),
    seconds: z.number().min(0.5).max(60),
    /** The bottom corner KWAZO is in (62b): left unless the person reaches it, then right. A clip made before says none. */
    mark: z.enum(["left", "right"]).default("left"),
    /** The clip's own wall and floor (65a): a clip's floor is not where its picture's is, nor its wall the same shade. */
    wall: exerciseWallSchema.optional(),
    floor: exerciseFloorSchema.optional(),
  })
  .strict();
export type ExerciseClip = z.infer<typeof exerciseClipSchema>;

/** A Compendium activity code: five digits. */
const compendiumCodeSchema = z.string().regex(/^\d{5}$/, { message: "a Compendium code is five digits, e.g. 02056" });

/** How common the exercise is (63h; Kd, rulings/2026-12-29-no-card-until-pro.md): how many of its lifts people have logged on
 *  Strength Level, the page that says so and the day it was read. The Library lists the most common first. */
export const exerciseLiftsSchema = z
  .object({
    count: z.number().int().min(1).max(10_000_000_000),
    page: z.string().regex(/^https:\/\/strengthlevel\.com\/strength-standards\/[a-z0-9]+(?:-[a-z0-9]+)*$/, { message: "the exercise's own page: https://strengthlevel.com/strength-standards/<name>" }),
    read: z.iso.date(),
  })
  .strict();
export type ExerciseLifts = z.infer<typeof exerciseLiftsSchema>;

export const exerciseFileSchema = z
  .object({
    id: exerciseIdSchema,
    status: z.enum(EXERCISE_STATUSES),
    kind: z.enum(EXERCISE_KINDS),
    level: z.enum(EXERCISE_LEVELS),
    /** Three rows, each from the file's source (§13.2): main (primary), also worked (other movers),
     *  keeps you steady (stabilisers). A muscle is named once in all three. */
    muscles: z
      .object({
        /** Twelve and fourteen since 65g: a jerk's or a clean's source names its shoulders, triceps, thighs, glutes and calves all as
         *  main. A copy of the app already installed reads 20 and 30. */
        main: z.array(muscleSchema).min(1).max(12),
        also: z.array(muscleSchema).max(10),
        steady: z.array(muscleSchema).max(14),
      })
      .strict(),
    /** Empty means no equipment. */
    equipment: z.array(z.enum(EXERCISE_EQUIPMENT)).max(4),
    set: setSchema,
    /** The energy is READ from the Compendium table by this code, never typed in the file. */
    energy: z.object({ compendium: compendiumCodeSchema }).strict(),
    /** Never left out: null says that Strength Level was looked at and has no page for this very exercise, and the Library
     *  lists it after the counted ones, A to Z. */
    lifts: exerciseLiftsSchema.nullable(),
    text: z.object({ en: exerciseTextSchema }).strict(),
    /** The proper sources the words were checked against (§11.3 step 5). */
    sources: z.array(sourceSchema).min(1).max(6),
    /** Made by `tools/library-media.ts` from Kd's `final` folder (job 62a); null until it is. */
    clip: exerciseClipSchema.nullable(),
    picture: exercisePictureSchema.nullable(),
    /** Made by the same command from the same folder (53m-i); missing for an exercise with no clip. */
    tracked: exerciseTrackedSchema.optional(),
    /** One of Kd's 20 free exercises (63h; rulings/2026-12-29-no-card-until-pro.md, rulings/2026-12-29-63h.md): the camera
     *  counts it on the free plan too, and every other exercise only on KWAZO Pro. A fixed list, held by name in
     *  `cameraStarters.test.ts`: a new exercise is never marked but by Kd's word. Missing: not free. */
    starter: z.literal(true).optional(),
  })
  .strict();
export type ExerciseFile = z.infer<typeof exerciseFileSchema>;

/** A MET is a whole number of tenths from 1.0 (sitting still) to 23.0 (the Compendium's fastest
 *  running), so 80 typed for 8.0, or 0.8, is refused. */
export const metSchema = z
  .number()
  .min(1)
  .max(23)
  .refine((met) => Math.abs(met * 10 - Math.round(met * 10)) < 1e-9, { message: "a MET has at most one decimal" });

/** The rows of the 2024 Adult Compendium of Physical Activities the Library uses, copied from
 *  its own pages: the code, the MET and the activity's words exactly, its double spaces included. */
export const compendiumTableSchema = z
  .object({
    edition: z.literal("2024 Adult Compendium of Physical Activities"),
    rows: z
      .array(
        z
          .object({
            code: compendiumCodeSchema,
            met: metSchema,
            words: z.string().min(3).max(300),
            page: z.url({ protocol: /^https$/ }),
          })
          .strict(),
      )
      .min(1),
  })
  .strict();
export type CompendiumTable = z.infer<typeof compendiumTableSchema>;
