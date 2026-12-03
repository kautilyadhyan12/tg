// The tests' video counts, written by a command (ROADMAP 54j).
//
// The proof's tables are pinned to how many videos, sets and people they hold, so that a table that quietly lost a video
// fails. Each exercise job grew them by hand, test by test, and one missed cost a GitHub run. Here every such size is
// worked out from the video list itself (scripts/movementVideos.ts), never by running the engine; the numbers are kept in
// test/video-counts.json, which `video-counts` writes, and the tests read them from there. A quick test holds the file to
// the list, so a job that adds videos and forgets the command fails at once on the laptop, naming the command.
//
// Only sizes are written here. What the videos DO (how many count right, how many read the same on the phone) stays in
// the tests themselves, by hand: a command that wrote results would hide a change in them.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { MOVEMENT_VIDEOS, forMovement, type MovementVideo } from "./movementVideos.js";

export const COUNTS_FILE = join(import.meta.dirname, "../test/video-counts.json");
export const COUNTS_COMMAND = "corepack pnpm --filter @app/movement video-counts";

/** Judged under a movement, as the replay tables pick them (`replayTable`): a count by eye, and no known wrong count about
 *  that movement (its own `under`, or the squat's at the top of the entry). */
const judgedUnder = (e: MovementVideo, movement: string): boolean => {
  const read = forMovement(e, movement);
  return read.reps !== null && read.open === undefined;
};
const of = (movement: string, entries: readonly MovementVideo[]): MovementVideo[] => entries.filter((e) => e.movement === movement);
/** A movement's own sets as the form proof picks them (`formRows`): a count by eye, and no known wrong count at the top of
 *  the entry. */
const formJudged = (movement: string, entries: readonly MovementVideo[]): MovementVideo[] => of(movement, entries).filter((e) => e.reps !== null && e.open === undefined);
/** The people whose videos set a movement's numbers. */
const setters = (movement: string, entries: readonly MovementVideo[]): Set<string> => new Set(of(movement, entries).filter((e) => e.sets).map((e) => e.person));
/** Of those sets, the ones whose person sets the movement's numbers: each is also run with that person left out. */
const leftOut = (movement: string, entries: readonly MovementVideo[]): MovementVideo[] => {
  const who = setters(movement, entries);
  return formJudged(movement, entries).filter((e) => who.has(e.person));
};
/** A movement's own sets with a count by eye (the moving cameras and the unsure, `reps: null`, left out). */
const counted = (movement: string, entries: readonly MovementVideo[]): MovementVideo[] => of(movement, entries).filter((e) => e.reps !== null);
const people = (list: readonly MovementVideo[]): number => new Set(list.map((e) => e.person)).size;

/** Every count, by its name, with what it counts. The names are the tests' own words for their tables. */
const COUNTS = {
  "proof videos": { what: "every video and set in the list, each a row of the proof", of: (es: readonly MovementVideo[]) => es.length },
  "squat sets with a count by eye": { what: "the squat's own sets with a count by eye, the moving cameras' left out", of: (es: readonly MovementVideo[]) => counted("squat", es).length },
  "squat sets judged": { what: "the squat's own sets it is judged on: a count by eye and no known wrong count", of: (es: readonly MovementVideo[]) => formJudged("squat", es).length },
  "squat sets whose person sets numbers": { what: "of those, the ones also run with their person left out of the numbers", of: (es: readonly MovementVideo[]) => leftOut("squat", es).length },
  "squat runs as filmed": { what: "the squat's judged sets as filmed, and again with their person left out", of: (es: readonly MovementVideo[]) => formJudged("squat", es).length + leftOut("squat", es).length },
  "squat sets the floor view tries": { what: "the squat's judged sets not filmed from the floor (the floor view redraws a raised phone)", of: (es: readonly MovementVideo[]) => of("squat", es).filter((e) => judgedUnder(e, "squat") && e.floor !== true).length },
  "other videos judged under the squat": { what: "every other movement's videos with a count by eye, judged under the squat", of: (es: readonly MovementVideo[]) => es.filter((e) => e.movement !== "squat" && judgedUnder(e, "squat")).length },
  "other videos the floor view tries": { what: "of those, the ones not filmed from the floor", of: (es: readonly MovementVideo[]) => es.filter((e) => e.movement !== "squat" && judgedUnder(e, "squat") && e.floor !== true).length },
  "lunge runs as filmed": { what: "the lunge's judged sets as filmed, and again with their person left out", of: (es: readonly MovementVideo[]) => formJudged("lunge", es).length + leftOut("lunge", es).length },
  "lunge people who set numbers": { what: "the people whose lunges set the lunge's numbers", of: (es: readonly MovementVideo[]) => setters("lunge", es).size },
  "sit-up people counted by eye": { what: "the people with a sit-up counted by eye", of: (es: readonly MovementVideo[]) => people(counted("sit-up", es)) },
  "hip thrust people counted by eye": { what: "the people with a hip thrust counted by eye", of: (es: readonly MovementVideo[]) => people(counted("hip-thrust", es)) },
} as const satisfies Record<string, { readonly what: string; readonly of: (es: readonly MovementVideo[]) => number }>;

export type CountName = keyof typeof COUNTS;
export const COUNT_NAMES = Object.keys(COUNTS).filter((k): k is CountName => k in COUNTS);

/** Every count, worked out from the list. */
export function videoCounts(entries: readonly MovementVideo[] = MOVEMENT_VIDEOS): ReadonlyMap<CountName, number> {
  return new Map(COUNT_NAMES.map((name) => [name, COUNTS[name].of(entries)]));
}

/** What each count counts, for the file's readers. */
export const countMeaning = (name: CountName): string => COUNTS[name].what;

/** The file as the command writes it: every count with what it counts, in the list's order. */
export function countsText(counts: ReadonlyMap<CountName, number>): string {
  const body = COUNT_NAMES.map((name) => ({ name, count: counts.get(name) ?? null, counts: countMeaning(name) }));
  return `${JSON.stringify({ writtenBy: COUNTS_COMMAND, counts: body }, null, 2)}
`;
}

/** The counts the file holds. A file that is not the command's, misses a count or names one the list does not have, is
 *  refused, naming the command that writes it. */
export function readCounts(text: string = readFileSync(COUNTS_FILE, "utf8")): ReadonlyMap<CountName, number> {
  const parsed: unknown = JSON.parse(text);
  const rows: unknown = typeof parsed === "object" && parsed !== null && "counts" in parsed ? parsed.counts : null;
  if (!Array.isArray(rows)) throw new Error(`${COUNTS_FILE} is not the counts file: run ${COUNTS_COMMAND}.`);
  const list: unknown[] = rows;
  const out = new Map<CountName, number>();
  for (const row of list) {
    if (typeof row !== "object" || row === null || !("name" in row) || !("count" in row)) throw new Error(`A row of ${COUNTS_FILE} has no name or count: run ${COUNTS_COMMAND}.`);
    const { name, count } = row;
    const known = COUNT_NAMES.find((n) => n === name);
    if (known === undefined) throw new Error(`${COUNTS_FILE} names a count the list does not have (${String(name)}): run ${COUNTS_COMMAND}.`);
    if (typeof count !== "number" || !Number.isInteger(count) || count < 0) throw new Error(`${COUNTS_FILE}: "${known}" is not a whole number: run ${COUNTS_COMMAND}.`);
    out.set(known, count);
  }
  const missing = COUNT_NAMES.filter((n) => !out.has(n));
  if (missing.length > 0) throw new Error(`${COUNTS_FILE} has no count for ${missing.join(", ")}: run ${COUNTS_COMMAND}.`);
  return out;
}

let kept: ReadonlyMap<CountName, number> | null = null;
/** A count as the file holds it: what a test pins its table to. */
export function countOf(name: CountName): number {
  kept ??= readCounts();
  const n = kept.get(name);
  if (n === undefined) throw new Error(`${COUNTS_FILE} has no count for ${name}: run ${COUNTS_COMMAND}.`);
  return n;
}

/** Writes the file; says which counts changed, from what to what. */
export function writeCounts(): string[] {
  const now = videoCounts();
  let before: ReadonlyMap<CountName, number> | null = null;
  try {
    before = readCounts();
  } catch {
    before = null;
  }
  writeFileSync(COUNTS_FILE, countsText(now));
  return COUNT_NAMES.filter((n) => before?.get(n) !== now.get(n)).map((n) => `${n}: ${String(before?.get(n) ?? "new")} -> ${String(now.get(n))}`);
}
