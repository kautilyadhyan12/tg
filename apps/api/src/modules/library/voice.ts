// Each exercise's own voice (Stage 5 53k): the coach's clips of its name and of how to do it, kept out of the phone app so
// that it stays the same size however many exercises there are. They are in git beside the lines they say
// (packages/movement/voice), so they go up with the server's own image and no hand copies them; each is asked for by its own
// sha256, as a picture is. Which clip is whose is read from the record of what each clip was heard saying (heard.json) and the
// how-to words of the exercise's own camera file, or, for a hold or a timer, which has none, of its movement's file. Both
// folders are found from this file's own place, as the Library's is.
import { readdirSync, readFileSync } from "node:fs";
import { z } from "zod";
import { exerciseIdSchema, exerciseVoiceOf, ofOneExercise, voiceHeardSchema, type ExerciseVoice, type VoiceHeard } from "@app/shared";
import { bytesAt, type LibraryMediaStore } from "./media.js";

export const MOVEMENT_FOLDER = new URL("../../../../../packages/movement/", import.meta.url);

/** What publishing reads of a camera file: the words that say how to do the exercise. The whole file is the movement
 *  package's own to check, and its tests do. */
const cueSchema = z.object({ id: exerciseIdSchema, cue: z.object({ words: z.string().min(1) }).optional() });
/** The same of a movement's file: only a hold's and a timer's say how to do an exercise (54q-ii). */
const howToSchema = z.object({ howTo: z.object({ exercise: exerciseIdSchema, words: z.string().min(1) }).optional() });

export function readHeard(folder: URL = MOVEMENT_FOLDER): VoiceHeard {
  return voiceHeardSchema.parse(JSON.parse(readFileSync(new URL("voice/heard.json", folder), "utf8")));
}

/** Each exercise's own voice, by its id word; null for one with none recorded. */
export function readVoices(folder: URL = MOVEMENT_FOLDER): (exercise: string) => ExerciseVoice | null {
  const heard = readHeard(folder);
  const filesOf = (part: string): unknown[] =>
    readdirSync(new URL(part, folder))
      .filter((name) => name.endsWith(".json"))
      .map((name): unknown => JSON.parse(readFileSync(new URL(part + name, folder), "utf8")));
  const cues = new Map<string, string>();
  for (const file of filesOf("movements/").map((f) => howToSchema.parse(f))) if (file.howTo !== undefined) cues.set(file.howTo.exercise, file.howTo.words);
  for (const file of filesOf("exercises/").map((f) => cueSchema.parse(f))) if (file.cue !== undefined) cues.set(file.id, file.cue.words);
  return (exercise) => exerciseVoiceOf(heard, exercise, cues.get(exercise) ?? null);
}

/** Voice clips from packages/movement/voice/clips, pictures and clips from `others`. The record is read once, when the first
 *  voice clip is asked for; a name it does not hold is not there. */
export function withVoices(others: LibraryMediaStore, folder: URL = MOVEMENT_FOLDER): LibraryMediaStore {
  let files: Map<string, string> | null = null;
  return {
    read: async (file) => {
      if (!file.endsWith(".m4a")) return others.read(file);
      files ??= new Map(readHeard(folder).clips.filter((c) => ofOneExercise(c.file)).map((c) => [`${c.sha256}.m4a`, c.file]));
      const clip = files.get(file);
      return clip === undefined ? null : bytesAt(new URL(`voice/clips/${clip}`, folder));
    },
  };
}
