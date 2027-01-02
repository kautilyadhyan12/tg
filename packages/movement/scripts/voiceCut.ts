// Cutting Kd's recording into the coach's clips (spec Part 2 §12.6; ROADMAP 53b-i), the parts the laptop tool decides
// with: where each wording lies in a part, and whether a clip says its own words. A clip cut or named wrongly would
// speak the wrong advice (§12.6), so every clip is read back as text by a speech reader and must say exactly its own
// wording; one that does not stops the whole cut, and nothing is written.

/** A quiet stretch of a part, seconds. */
export interface Silence {
  readonly start: number;
  readonly end: number;
}

/** One wording's stretch of a part, seconds, padded into the quiet on each side. */
export interface Span {
  readonly start: number;
  readonly end: number;
}

/** How quiet is quiet: ffmpeg's silencedetect at -40 dB, held this long (s). Kd's first v4 take (2026-11-27) put 0.27 to
 *  0.59 s between lines where no pause was asked for; with "[long pause]", 0.64 to 1.99 s. */
export const QUIET_DB = -40;
export const QUIET_S = 0.2;
/** The shortest pause taken between two wordings, seconds: "[long pause]" gave 0.64 s and more. A pause inside a line
 *  ("Better. That one counts.") is shorter, and the read-back refuses a clip cut there. */
export const LEAST_GAP = 0.45;
/** Room kept before and after a wording's sound, seconds, inside its pauses: speech starts and ends softer than -40 dB. */
export const PAD_BEFORE = 0.08;
export const PAD_AFTER = 0.15;

/** The quiet stretches in ffmpeg's silencedetect log. A part that ends in silence has no end line for it: it ends at the
 *  part's end. */
export function silencesOf(log: string, duration: number): Silence[] {
  const out: Silence[] = [];
  let start: number | null = null;
  for (const m of log.matchAll(/silence_(start|end): (-?[\d.]+)/g)) {
    const at = Number(m[2]);
    if (m[1] === "start") start = Math.max(0, at);
    else if (start !== null) {
      out.push({ start, end: at });
      start = null;
    }
  }
  if (start !== null) out.push({ start, end: duration });
  return out;
}

/** Each wording's stretch, for a part of `n` wordings: the cuts are the `n - 1` longest pauses between sounds, each at
 *  least `LEAST_GAP`; a quiet start or end of the part is never a cut. Refused, with why, when the part does not hold
 *  `n` wordings so. */
export function spansOf(silences: readonly Silence[], duration: number, n: number): Span[] | string {
  const inner = silences.filter((s) => s.start > 0.01 && s.end < duration - 0.01);
  const lead = silences.find((s) => s.start <= 0.01);
  const tail = silences.find((s) => s.end >= duration - 0.01);
  const cuts = [...inner]
    .sort((a, b) => b.end - b.start - (a.end - a.start))
    .slice(0, n - 1)
    .sort((a, b) => a.start - b.start);
  const long = cuts.filter((s) => s.end - s.start >= LEAST_GAP);
  if (long.length < n - 1) return `${String(long.length + 1)} wordings found where ${String(n)} were asked for: a pause between two lines is missing or shorter than ${String(LEAST_GAP)} s.`;
  const soundStart = lead?.end ?? 0;
  const soundEnd = tail?.start ?? duration;
  const bounds = [{ start: 0, end: soundStart }, ...cuts, { start: soundEnd, end: duration }];
  const spans: Span[] = [];
  for (let i = 0; i + 1 < bounds.length; i++) {
    const before = bounds[i];
    const after = bounds[i + 1];
    if (before === undefined || after === undefined) continue;
    const from = Math.max((before.start + before.end) / 2, before.end - PAD_BEFORE);
    const to = Math.min((after.start + after.end) / 2, after.start + PAD_AFTER);
    if (to - from < 0.2) return `wording ${String(i + 1)} is shorter than 0.2 s.`;
    spans.push({ start: from, end: to });
  }
  return spans;
}

/** Every stretch of sound in a recording between two pauses long enough to part two wordings, whatever it holds and however many
 *  there are (`voice-cut --find`, 53j), each padded into its pauses as `spansOf` does. A line with a long pause of its own
 *  ("Better. That one counts.") comes as two: `joined` gives what two or three neighbours say together. */
export function stretchesOf(silences: readonly Silence[], duration: number): Span[] {
  const inner = silences.filter((s) => s.start > 0.01 && s.end < duration - 0.01 && s.end - s.start >= LEAST_GAP).length;
  const spans = spansOf(silences, duration, inner + 1);
  return typeof spans === "string" ? [] : spans;
}

/** Where a wording is said among the stretches of a recording, each with what was heard in it: one stretch, or up to three in a
 *  row said as one line, only where together they say exactly the wording. */
export function foundIn(heard: readonly string[], spans: readonly Span[], wording: string): Span[] {
  const out: Span[] = [];
  for (let i = 0; i < spans.length; i++) {
    for (let n = 1; n <= 3 && i + n <= spans.length; n++) {
      const first = spans[i];
      const last = spans[i + n - 1];
      if (first !== undefined && last !== undefined && saysIt(heard.slice(i, i + n).join(" "), wording)) out.push({ start: first.start, end: last.end });
    }
  }
  return out;
}

/** A clip quieter than this as recorded holds no speech, LUFS: a spoken line from ElevenLabs reads about -20, and a
 *  silent stretch -70 or "-inf". */
export const LOUDEST_SILENCE = -45;

export const silentClip = (lufs: number): boolean => !(lufs > LOUDEST_SILENCE);

/** How loud every clip is, LUFS, and how far from it one may be: a line must never be lost beside a louder one. */
export const LEVEL = -16;
export const LEVEL_WITHIN = 1;

export const atLevel = (lufs: number): boolean => Math.abs(lufs - LEVEL) <= LEVEL_WITHIN;

/** The whole loudness of a file, from the log of ffmpeg's ebur128 (its closing summary): "-inf", or the meter's own floor of -70,
 *  for silence. ffmpeg's loudnorm evened the clips until 53j and left 183 of the 211 clips shorter than its 3 s window 1 to 54
 *  LU too quiet (Kd, 2026-12-17: "some sound are loud some are very low"), so the tool sets each clip's gain itself. */
export function loudnessOf(log: string): number {
  const said = /Integrated loudness:\s+I:\s+(-?[\d.]+|-inf) LUFS/.exec(log.slice(log.lastIndexOf("Summary:")))?.[1];
  if (said === undefined) throw new Error(`ebur128 gave no loudness: ${log.slice(-300)}`);
  return said === "-inf" ? Number.NEGATIVE_INFINITY : Number(said);
}

/** A lone number as the read-back may write it, and its word. The tens since 54n-i: whisper hears Kd's "Bench at about thirty
 *  degrees." as "30 degrees", on both models. */
const NUMBERS: Readonly<Record<string, string>> = {
  "0": "zero",
  "1": "one",
  "2": "two",
  "3": "three",
  "4": "four",
  "5": "five",
  "6": "six",
  "7": "seven",
  "8": "eight",
  "9": "nine",
  "10": "ten",
  "20": "twenty",
  "30": "thirty",
  "40": "forty",
  "45": "forty five",
  "50": "fifty",
  "60": "sixty",
  "70": "seventy",
  "80": "eighty",
  "90": "ninety",
};

/** Words a reader writes as one or as two, which sound the same, each read as the two (54t-iii: "side on to it" was heard as "side onto it"
 *  by both models; 54o-i: "free hand on a bench" as "freehand on a bench"; 54o-ii: "pulldown" as "pull down"). */
const ONE_WORD: Readonly<Record<string, string>> = { onto: "on to", freehand: "free hand", pulldown: "pull down" };
/** An exercise's name that a reader writes as other words with the very same sounds (54q-ii: "L-sit." was heard as "Else it." by both
 *  models). No line says those words, so none can be taken for it. */
const SAME_SOUND: readonly (readonly [RegExp, string])[] = [[/\belse it\b/g, "l sit"]];

/** Words as the read-back is compared: lower case, no punctuation or apostrophes, a lone number as its word, and a word of
 *  `ONE_WORD` as the two it sounds like. */
export function wordsOf(text: string): string[] {
  const plain = text
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/-/g, " ");
  return SAME_SOUND.reduce((said, [heard, name]) => said.replace(heard, name), plain)
    .split(/\s+/)
    .filter((w) => w.length > 0)
    .flatMap((w) => (NUMBERS[w] ?? ONE_WORD[w] ?? w).split(" "));
}

/** Whether a clip's read-back says exactly its own wording: every word, in order, nothing more. Never near enough: a
 *  clip that says another line, half a line, or two lines run together is refused. */
export function saysIt(heard: string, wording: string): boolean {
  const a = wordsOf(heard);
  const b = wordsOf(wording);
  return a.length === b.length && a.every((w, i) => w === b[i]);
}

/** The speech reader's own text: whisper.cpp's command line prints each piece on its own line, with its times when they
 *  are not turned off; a bracketed note ("[BLANK_AUDIO]") is no words. */
export function heardOf(stdout: string): string {
  return stdout
    .split(/\r?\n/)
    .map((l) => l.replace(/^\[[\d:.]+ --> [\d:.]+\]\s*/, "").trim())
    .filter((l) => l.length > 0 && !/^\[[A-Z_ ]+\]$/.test(l))
    .join(" ");
}
