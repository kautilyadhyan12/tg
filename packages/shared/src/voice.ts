// The coach's voice (spec Part 2 §12.6; ROADMAP Stage 5 53b-i): every line the coach can say, as data, in one file
// (packages/movement/voice/lines.json). Kd records the lines by hand on his ElevenLabs plan from the script this file
// makes, never through the API (RULINGS 2026-10-18); a laptop tool cuts his recording into one clip a wording and reads
// each back to check it says its own words (packages/movement/scripts/voice-cut.ts).
//
// A line belongs to one thing the engine detects (§12.6: "a line belongs to one thing the engine detects and plays only
// when that has just happened"): `when` names it. A "rule" line is what a movement's or an exercise's own words say
// (a rep's reason, "Go lower to count."; a mistake's correction, "Keep your knees in line with your toes."), found by
// those very words, so one phrase is one thing in every exercise. Several wordings a line, each a whole sentence, the first
// the screen's own words: a line heard every set has the most, since a member who trains every day would soon tire of one
// (Kd, 2026-12-17). The coach goes through a line's wordings before any comes back.
import { z } from "zod";
import { SHOWN_MOST, SPOKEN_MOST } from "./movementDefinition.js";

export const VOICE_FORMAT = 1;

/** What a line is said for:
 *   - "rule": the words a movement or an exercise file gives (a rep's reason, a mistake's correction, an exercise's
 *     how-to, 54a), the first wording being those words exactly;
 *   - "halfway", "two more", "last one": the set's count against its target;
 *   - "set complete": the set has ended;
 *   - "place the phone": the camera screen opens for an exercise: where the phone goes, like the picture (53l); "alone": for an
 *     exercise with no picture of its own, which is told nothing of a picture; "side on": for one with no picture that the camera
 *     counts only side on (54t-i: a kettlebell swing facing the phone counts nothing); "near hand": for a one-handed exercise
 *     counted side on, the weight in the hand nearer the phone (54t-i: in the far hand the body hides the arm that holds it), a bell,
 *     or, "near hand, dumbbell", a dumbbell (54t-iii); "near leg": the same for one done with one leg, standing (54r);
 *   - "step back ...", "phone back ...": some part of the body the exercise needs ("whole", or "upper" for one the arms alone
 *     do) is not in the picture: the person steps back, or, where the exercise is done at a bench, a machine, a rack or a
 *     bar that stands still, the phone is moved back (53l);
 *   - "phone back or turn": the same, with the phone stood upright and the body, in an exercise that lies wide, cut off at the picture's
 *     sides alone: turned on its side, the phone would hold all of it (53q-ii);
 *   - "start position": all the camera needs is in view, and the person is not in the exercise's start position (53l);
 *   - "no reps": the person has been in view and moving for a while and no rep has counted (53l);
 *   - "lost": the camera has not seen the person for a while;
 *   - "moved": the phone itself is moving (knocked, picked up or held by hand), so nothing it sees counts (53c);
 *   - "hold still": the camera sees the person and waits for them to stand still in their start position before it can
 *     count, as they set up or after they turn to face another way (54a, Kd: else "they would think it is a fault");
 *   - "face the phone": the camera sees the person in their start position, side on to a movement it counts only facing
 *     the phone (the squat jack's feet jumping out), and waits for them to turn (the review of 54b, H2);
 *   - "waiting": somebody stands in the person's place and the camera has not yet taken them, most often the member back
 *     from the phone after a Pause (52d-i's 3 s there; 54a);
 *   - "counts now": a rep counts after the coach said why the one before did not;
 *   - "better": a mistake the coach corrected is fine on the next rep it is seen;
 *   - "good form": reps in a row in which every mistake the camera checks and saw was done right (54a);
 *   - "keep pushing": a rep that took clearly longer than the person's own first reps, as they tire (54a);
 *   - "great set": the set has ended, every counted rep's checked mistakes seen and done right (54a);
 *   - "keep going", "keep holding": encouragement in a long silence during reps, or during a hold (53j);
 *   - "encourage": encouragement as a set's rest begins (53j). None of the three says how the set was done, since no camera
 *     need have seen it;
 *   - "name": an exercise's name (its line's id is `name_<exercise>`), said after "Next exercise." (53j; Kd, 2026-12-17). Spoken only,
 *     never shown, so it is written as it is said ("Easy bar curl.");
 *   - "get ready", "rest", "next exercise", "workout complete": the workout's own (job 64b), recorded once with the rest;
 *     "get ready" also begins a set followed along with its clip (53b-ii). */
export const VOICE_WHENS = [
  "rule",
  "halfway",
  "two more",
  "last one",
  "set complete",
  "place the phone",
  "place the phone alone",
  "place the phone side on",
  "place the phone near hand",
  "place the phone near hand, dumbbell",
  "place the phone near leg",
  "place the phone in front",
  "place the phone head end",
  "step back whole",
  "step back upper",
  "phone back whole",
  "phone back upper",
  "phone back or turn",
  "start position",
  "start position alone",
  "no reps",
  "no reps alone",
  "lost",
  "moved",
  "hold still",
  "face the phone",
  "waiting",
  "counts now",
  "better",
  "good form",
  "keep pushing",
  "great set",
  "keep going",
  "keep holding",
  "encourage",
  "name",
  "get ready",
  "rest",
  "next exercise",
  "workout complete",
] as const;
export type VoiceWhen = (typeof VOICE_WHENS)[number];

/** The workout's own lines, used by job 64b: recorded with the rest so that Kd records once. */
export const WORKOUT_WHENS: readonly VoiceWhen[] = ["get ready", "rest", "next exercise", "workout complete"];

/** A wording: one short whole sentence, as the coach says it; a how-to two (`SPOKEN_MOST`). Every line said for a rule
 *  is one of the very sentences a movement or exercise file gives (voiceLines.ts `voiceGaps`); every line but a how-to
 *  (`HOW_TO`) stays within the screen's `SHOWN_MOST`, since the screen shows the first wording of some ("counts now",
 *  "better", "good form"); only a how-to, spoken and never shown (54h's review, L2), and "no reps", which the screen says in
 *  fewer words (53l), are longer. */
const wording = z
  .string()
  .min(2)
  .max(SPOKEN_MOST)
  .regex(/^[A-Z][^\n<>]*[.!]$/);

/** The most wordings a line has: the encouragement at each set's end, heard the most in a workout (53j). */
export const WORDINGS_MOST = 20;

/** A how-to's line id begins so: `how_<exercise>`. */
export const HOW_TO = "how_";
/** An exercise's name's line id: `name_<exercise>`, the exercise's own id. */
export const NAME = "name_";

export const voiceLineSchema = z
  .object({
    /** The line's own id word; its clips are `<id>_<n>.m4a`, n from 1, one for each wording in order. */
    id: z
      .string()
      .min(1)
      .max(60)
      .regex(/^[a-z][a-z0-9_]*$/),
    when: z.enum(VOICE_WHENS),
    wordings: z.array(wording).min(1).max(WORDINGS_MOST),
  })
  .strict()
  .refine((l) => new Set(l.wordings).size === l.wordings.length, { message: "every wording of a line is its own" })
  .refine((l) => l.id.startsWith(NAME) === (l.when === "name"), { message: `an exercise's name, and no other line, is ${NAME}<exercise>` })
  .refine((l) => l.id.startsWith(HOW_TO) || l.when === "no reps" || l.wordings.every((w) => w.length <= SHOWN_MOST), {
    message: `a line the screen may show stays within ${String(SHOWN_MOST)} characters; only a how-to (${HOW_TO}...) and "no reps", which the screen says shorter, are longer`,
  });

export const voiceSchema = z
  .object({
    format: z.literal(VOICE_FORMAT),
    /** Raised whenever a wording changes: the clips are recorded for one version. */
    version: z.number().int().positive().max(2_147_483_647),
    /** The one voice and its settings, named once, so every line sounds the same (spec §11.8). */
    voice: z
      .object({
        name: z.string().min(1).max(60),
        model: z.string().min(1).max(60),
        settings: z.string().min(1).max(400),
      })
      .strict(),
    lines: z.array(voiceLineSchema).min(1).max(800),
  })
  .strict()
  .refine((v) => new Set(v.lines.map((l) => l.id)).size === v.lines.length, { message: "every line has its own id" })
  .refine((v) => new Set(v.lines.flatMap((l) => l.wordings)).size === v.lines.reduce((n, l) => n + l.wordings.length, 0), {
    message: "a wording belongs to one line",
  })
  .refine((v) => VOICE_WHENS.every((w) => w === "rule" || w === "name" || v.lines.filter((l) => l.when === w).length <= 1), {
    message: "the set's own lines are one each",
  });

export type VoiceLine = z.infer<typeof voiceLineSchema>;
export type Voice = z.infer<typeof voiceSchema>;

/** What the cutting tool heard each clip say (packages/movement/voice/heard.json): a clip is named by its bytes' SHA-256,
 *  so a test can check that every clip in the app is the very one heard saying its own words. */
export const voiceHeardSchema = z
  .object({
    /** The lines file's version the clips were recorded for. */
    version: z.number().int().positive(),
    voice: z.string().min(1).max(200),
    reader: z.string().min(1).max(200),
    clips: z
      .array(
        z
          .object({
            file: z.string().regex(/^[a-z][a-z0-9_]*_\d+\.m4a$/),
            words: wording,
            heard: z.string().max(400),
            /** The reader's model that heard it say exactly its wording. */
            by: z.string().min(1).max(60),
            sha256: z.string().regex(/^[0-9a-f]{64}$/),
            seconds: z.number().positive(),
            /** How loud the kept clip itself is, LUFS (EBU R128), measured on its own file after it was made. */
            lufs: z.number(),
          })
          .strict(),
      )
      .max(2000),
  })
  .strict();

export type VoiceHeard = z.infer<typeof voiceHeardSchema>;

/** A clip's file name: the line's id and the wording's place, from 1. */
export const clipName = (line: Pick<VoiceLine, "id">, wordingIndex: number): string => `${line.id}_${String(wordingIndex + 1)}.m4a`;

/** Whether a line, or a clip, is one exercise's own: its how-to or its name. Those are kept in packages/movement/voice/clips and
 *  downloaded with the exercise's picture and clip (53k), so that the app stays the same size however many exercises there are;
 *  every other line's clips are in the app. */
export const ofOneExercise = (idOrFile: string): boolean => idOrFile.startsWith(HOW_TO) || idOrFile.startsWith(NAME);

/** A voice clip's file on the server and on the phone: its own sha256, as a picture's and a clip's, so the name can only ever
 *  fetch the recording it names. */
export const voiceFileSchema = z.string().regex(/^[0-9a-f]{64}\.m4a$/, { message: "a voice clip is named by its sha256: 64 hex digits, then .m4a" });

/** An exercise's own voice (53k), in the Library's download: its name spoken, and how to do it. Null: not recorded. */
export const exerciseVoiceSchema = z.object({ name: voiceFileSchema.nullable(), howTo: voiceFileSchema.nullable() }).strict();
export type ExerciseVoice = z.infer<typeof exerciseVoiceSchema>;

/** An exercise's own voice, found by what each clip was heard saying: the name is the clip of its own name line; the how-to is
 *  the how-to clip heard saying the very words its camera file gives (`cue`), never another's. Null where it has neither. */
export function exerciseVoiceOf(heard: VoiceHeard, exercise: string, cue: string | null): ExerciseVoice | null {
  const fileOf = (clip: VoiceHeard["clips"][number] | undefined): string | null => (clip === undefined ? null : `${clip.sha256}.m4a`);
  const name = fileOf(heard.clips.find((c) => c.file === clipName({ id: `${NAME}${exercise}` }, 0)));
  const howTo = cue === null ? null : fileOf(heard.clips.find((c) => c.file.startsWith(HOW_TO) && c.words === cue));
  return name === null && howTo === null ? null : { name, howTo };
}
