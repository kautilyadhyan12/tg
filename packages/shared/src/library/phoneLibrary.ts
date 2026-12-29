// The phone's own reading of the Library download (spec Part 2 §13.4 "For job 63", §13.1 principle 7).
// The server's schema refuses a word outside its lists; an installed phone must not, or a list that grew
// after the app was installed would empty its Library. So here every word is any short text, an unknown
// fact is kept out of the way, and one exercise that cannot be read is left out while the rest are shown.
// What is never loosened: an exercise whose cautions cannot be read is left out, never shown without them.
import { z } from "zod";
import { KEYPOINT_COUNT } from "../pose.js";
import { voiceFileSchema } from "../voice.js";

const word = z.string().min(1).max(60);
const line = z.string().min(1).max(600);
/** A picture's or clip's floor line and colour (65a): none when it has none, or when the phone cannot read it. */
const phoneFloorSchema = z
  .object({ at: z.number().int().min(1).max(10_000), colour: z.string().regex(/^#[0-9A-Fa-f]{6}$/) })
  .nullable()
  .catch(null)
  .default(null);
/** A picture's or clip's wall down each side, top to floor line, as colours evenly spaced (65a): none when it has none, or
 *  when the phone cannot read it. */
const phoneWallSide = z.array(z.string().regex(/^#[0-9A-Fa-f]{6}$/)).min(2).max(17);
const phoneWallSchema = z.object({ left: phoneWallSide, right: phoneWallSide }).nullable().catch(null).default(null);

const phoneVoiceFile = voiceFileSchema.nullable().catch(null).default(null);

const phoneWebp = z.string().regex(/^[0-9a-f]{64}\.webp$/);

/** The picture made small for the lists (53m-i): none when it has none, or when the phone cannot read it, and the lists show
 *  the full picture, as before. */
const phoneSmallSchema = z
  .object({ file: phoneWebp, width: z.number().int().min(1).max(10_000), height: z.number().int().min(1).max(10_000) })
  .nullable()
  .catch(null)
  .default(null);

/** One of the tracked picture's 33 points: shares of its width and height, or null where it is not drawn. A point the phone
 *  cannot read is not drawn; the others are. */
const phonePointSchema = z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]).nullable().catch(null);

/** The camera question's picture (53m-i): none when it has none, or when the phone cannot read it, and the question is 53l's
 *  box. Points that cannot be read as 33 are none: the picture is shown with no lines. */
const phoneTrackedSchema = z
  .object({
    file: phoneWebp,
    width: z.number().int().min(1).max(10_000),
    height: z.number().int().min(1).max(10_000),
    points: z.array(phonePointSchema).length(KEYPOINT_COUNT).nullable().catch(null).default(null),
  })
  .nullable()
  .catch(null)
  .default(null);

/** One exercise as the phone reads it. Facts it does not know are ignored (not refused). */
export const phoneLibraryEntrySchema = z.object({
  id: word,
  status: word,
  kind: word,
  level: word,
  muscles: z.object({
    main: z.array(word).max(20),
    also: z.array(word).max(30).default([]),
    steady: z.array(word).max(30).default([]),
  }),
  equipment: z.array(word).max(10),
  set: z.object({
    measuredIn: word,
    /** Whether a set usually takes a weight ("never" · "may" · "usually"); a word the phone does not know is kept.
     *  My Workout offers a weight on every exercise whatever it says (Kd, 64a-i's click-through). */
    weight: word.optional().catch(undefined),
    /** Whether a set is done for each side; one that cannot be read is "no". */
    eachSide: z.boolean().catch(false).default(false),
    /** Whether the legs or arms take turns within a set, its number being for both together (65c); one that cannot be read is "no". */
    sidesTakeTurns: z.boolean().catch(false).default(false),
    /** Whether one hand does the whole set and the other the next (65g); one that cannot be read is "no". */
    changeHandsEachSet: z.boolean().catch(false).default(false),
    start: z.object({
      sets: z.number().int().min(1).max(50),
      reps: z.number().int().min(1).max(1000).optional(),
      seconds: z.number().int().min(1).max(36_000).optional(),
    }),
  }),
  /** The Compendium MET the server read for it; a phone that cannot read it shows no effort. */
  met: z.number().min(0.5).max(30).nullable().catch(null),
  /** How many of its lifts people have logged (63h): the Library lists the most first. One with none, one the phone cannot
   *  read, or a copy published before it, comes after them, A to Z. */
  lifts: z.object({ count: z.number().int().min(0) }).nullable().catch(null).default(null),
  text: z.object({
    en: z.object({
      name: z.string().min(1).max(80),
      otherNames: z.array(z.string().min(1).max(80)).max(20).default([]),
      about: line,
      steps: z.array(line).min(1).max(20),
      /** As many as a published page may hold: its camera file's list (spec §13.3). */
      mistakes: z.array(z.object({ id: word, says: line })).max(20),
      /** Required, an empty list included: an exercise is never shown with its cautions lost. */
      cautions: z.array(line).max(10),
    }),
  }),
  sources: z.array(z.object({ name: z.string().min(1).max(200), url: z.string().max(400) })).max(10).default([]),
  /** The exercise's own picture (62a): its file, named by its sha256, its shape and the colour round its edge. One the
   *  phone cannot read is none, and the exercise shows the app's picture of its kind, as before. */
  picture: z
    .object({
      file: z.string().regex(/^[0-9a-f]{64}\.webp$/),
      width: z.number().int().min(1).max(10_000),
      height: z.number().int().min(1).max(10_000),
      ground: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
      /** Where its floor meets its wall, and the floor's colour (65a): the phone runs the floor's colour round it below
       *  that line. One the phone cannot read is none: the wall's colour runs all round, as before. */
      wall: phoneWallSchema,
      floor: phoneFloorSchema,
      /** The picture made small for the lists (53m-i). */
      small: phoneSmallSchema,
    })
    .nullable()
    .catch(null)
    .default(null),
  /** The camera question's picture with the body's points (53m-i). */
  tracked: phoneTrackedSchema,
  /** The exercise's clip (62a; played in 62b). One the phone cannot read is none. */
  clip: z
    .object({
      file: z.string().regex(/^[0-9a-f]{64}\.mp4$/),
      width: z.number().int().min(1).max(10_000),
      height: z.number().int().min(1).max(10_000),
      seconds: z.number().min(0).max(600),
      /** The bottom corner KWAZO is in (62b); a page's own buttons keep to the other. */
      mark: z.enum(["left", "right"]).catch("left").default("left"),
      /** The clip's own wall and floor (65a), drawn round it while it plays. */
      wall: phoneWallSchema,
      floor: phoneFloorSchema,
    })
    .nullable()
    .catch(null)
    .default(null),
  /** Its own voice (53k): the coach's clips of its name and of how to do it. One the phone cannot read, or a copy published
   *  before it, has none, and the coach leaves that line unsaid. */
  voice: z.object({ name: phoneVoiceFile, howTo: phoneVoiceFile }).nullable().catch(null).default(null),
  /** One of the 20 free exercises (63h): the camera counts it on the free plan too. One the phone cannot read, or a copy
   *  published before the mark, is not free. */
  starter: z.boolean().catch(false).default(false),
});
export type PhoneLibraryEntry = z.infer<typeof phoneLibraryEntrySchema>;

/** The download's frame as the phone reads it: each exercise is read on its own, by `readPhoneLibrary`. */
export const phoneLibraryDownloadSchema = z.object({
  fingerprint: z.string().regex(/^[0-9a-f]{64}$/),
  version: z.number().int().positive(),
  list: z.object({
    exercises: z.array(z.unknown()).max(5000),
    camera: z.array(z.unknown()).max(5000).default([]),
  }),
});
export type PhoneLibraryDownload = z.infer<typeof phoneLibraryDownloadSchema>;

export interface PhoneLibrary {
  fingerprint: string;
  version: number;
  /** Every exercise that could be read, the retired and hidden ones included (history names them). */
  exercises: PhoneLibraryEntry[];
  /** Exercise folder 1's camera data, carried as it came (§13.3). */
  camera: unknown[];
  /** How many exercises could not be read and were left out. */
  unread: number;
}

/** Reads a download, exercise by exercise; null when its frame itself cannot be read. */
export function readPhoneLibrary(raw: unknown): PhoneLibrary | null {
  const reading = readEach(raw);
  let at = reading.next();
  while (at.done !== true) at = reading.next();
  return at.value;
}

/** The same reading, with `step` asked after each exercise: where it gives a wait, the reading waits for it (53m-iii). A phone
 *  reading 2000 exercises gives itself back to a finger between them, never held for the whole Library at once. */
export async function readPhoneLibraryInSteps(raw: unknown, step: () => Promise<void> | undefined): Promise<PhoneLibrary | null> {
  const reading = readEach(raw);
  let at = reading.next();
  while (at.done !== true) {
    const wait = step();
    if (wait !== undefined) await wait;
    at = reading.next();
  }
  return at.value;
}

/** One reading for both: it stops after each exercise. */
function* readEach(raw: unknown): Generator<undefined, PhoneLibrary | null, undefined> {
  const frame = phoneLibraryDownloadSchema.safeParse(raw);
  if (!frame.success) return null;
  const exercises: PhoneLibraryEntry[] = [];
  const seen = new Set<string>();
  let unread = 0;
  for (const one of frame.data.list.exercises) {
    const entry = phoneLibraryEntrySchema.safeParse(one);
    if (!entry.success || seen.has(entry.data.id)) unread += 1;
    else {
      seen.add(entry.data.id);
      exercises.push(entry.data);
    }
    yield undefined;
  }
  return { fingerprint: frame.data.fingerprint, version: frame.data.version, exercises, camera: frame.data.list.camera, unread };
}
