import { coachWords, type CoachWords, type Say } from "@app/movement";
import voiceJson from "@app/movement/voice/lines.json";
import { voiceSchema, type Voice, type VoiceWhen } from "@app/shared";

// The coach's voice (ROADMAP Stage 5 53b-i; spec Part 2 §12.6): the lines file the engine's coach speaks from, checked
// once, and which clip says a line. A line is found by its first wording, the screen's own words; the coach says its
// wordings in turn, all of them before one comes back, in an order of the workout's own (53j, Kd 2026-12-17: a member who
// trains every day tires of the same words), so a line that comes back is said another way.
//
// An exercise's own clips, its name and its how-to, are not in the app: they are downloaded with it (53k, `workoutCoach.ts`).

export const VOICE: Voice = voiceSchema.parse(voiceJson);
export const COACH_WORDS: CoachWords = coachWords(VOICE);

/** A clip: its line's id and the wording's place in it. `from`: where an exercise's own clip is, its file on this phone (53k);
 *  without it, the clip is one of the app's own (`VOICE_CLIPS`). */
export interface Clip {
  readonly id: string;
  readonly index: number;
  readonly from?: ClipFile;
}

/** What the phone's player plays: one of the app's own sounds, by Metro's number, or a file's address on this phone. */
export type ClipFile = number | string;

/** The file that says this clip: an exercise's own, downloaded, before one of the app's own (`clips`, by line and wording); none
 *  where it has neither, and then it is left unsaid. */
export const fileOf = (clip: Clip, clips: Readonly<Record<string, readonly number[]>>): ClipFile | undefined => clip.from ?? clips[clip.id]?.[clip.index];

/** A number from a text, always the same one for the same text (FNV-1a, its bits then mixed). */
function numberOf(text: string): number {
  let h = 2_166_136_261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16_777_619);
  h = Math.imul(h ^ (h >>> 16), 2_246_822_507);
  h = Math.imul(h ^ (h >>> 13), 3_266_489_909);
  return (h ^ (h >>> 16)) >>> 0;
}

/** The wording a line is said in when it was said `times` times before: each once before any comes back, in the order that
 *  `order` gives this line (the file's own order with none). */
export function wordingAt(id: string, count: number, times: number, order: string): number {
  const places = Array.from({ length: count }, (_, i) => i);
  if (order !== "") places.sort((a, b) => numberOf(`${order}/${id}/${String(a)}`) - numberOf(`${order}/${id}/${String(b)}`) || a - b);
  return places[times % count] ?? 0;
}

/** The clip that says this line this time; null for words no line has (none: a test holds every sentence to a line).
 *  `order`: the workout's own order of wordings. */
export function clipOf(say: Pick<Say, "words" | "times" | "first">, order = "", voice: Voice = VOICE): Clip | null {
  const line = voice.lines.find((l) => l.wordings[0] === say.words);
  if (line === undefined) return null;
  return { id: line.id, index: say.first === true ? 0 : wordingAt(line.id, line.wordings.length, say.times, order) };
}

/** A set's or the workout's own line: one of each, unlike the files' words and the exercises' names. */
export type OwnWhen = Exclude<VoiceWhen, "rule" | "name">;

/** The set's or the workout's own line for this ("get ready", "halfway"), as the coach's words for it: its first wording. */
export function wordsFor(when: OwnWhen, voice: Voice = VOICE): string {
  const words = voice.lines.find((l) => l.when === when)?.wordings[0];
  if (words === undefined) throw new Error(`The voice file has no "${when}" line.`);
  return words;
}

/** The clip of such a line in its first wording: Follow along's timer in Try the camera (53b-ii) says each at most once a
 *  set, Reset set starting the set again. */
export const clipFor = (when: OwnWhen): Clip | null => clipOf({ words: wordsFor(when), times: 0 });
