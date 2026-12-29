// Searching the Library on the phone (spec Part 2 §13.6): it reads names, other names, muscles and
// equipment, with name matches first. Pure, and tested as a table of every class of match.
import { EXERCISE_MUSCLE_LABELS, type PhoneLibraryEntry } from "@app/shared";
import { equipmentWord, kindWord, muscleLabel } from "./words";

/** Lower case, accents and marks off, every run of other characters one space: "Press-up" → "press up". */
export function normalise(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const squash = (s: string): string => s.replace(/ /g, "");

/** What people type for a muscle, beside its name (L6 of 63a's round one): a word is matched as itself OR as the
 *  muscle it stands for, never only the latter, so "raise calf" still finds a "Calf Raise". */
const MUSCLE_ALIASES: Readonly<Record<string, string>> = {
  quads: "quadriceps",
  quad: "quadriceps",
  pecs: "chest",
  pec: "chest",
  delts: "shoulders",
  delt: "shoulders",
  hams: "hamstrings",
  hammies: "hamstrings",
  bis: "biceps",
  tris: "triceps",
  calf: "calves",
  glute: "glutes",
  lat: "lats",
  trap: "traps",
  core: "abs",
};

/** The words of the muscles' plain names ("biceps", "quadriceps", "glutes"). A search made only of these
 *  is read against plain names alone: "biceps" is the arm's, never the hamstring's anatomical "biceps femoris"
 *  (which a search for "biceps femoris" or "femoris" still finds). */
const PLAIN_MUSCLE_WORDS: readonly string[] = [...new Set(Object.values(EXERCISE_MUSCLE_LABELS).flatMap((l) => normalise(l.name).split(" ")))];

/** How well one name matches, best first; null for none.
 *  0 the whole name · 1 the name starts with it · 2 every word of the search starts a word of the name ·
 *  3 the name holds it, spaces and marks aside ("pushup" in "Incline Push-up"). Spaces and marks aside, the
 *  whole name is still 0 and its start still 1: "pushup" is Push-up's own name. */
function nameTier(name: string, query: string, words: readonly string[]): number | null {
  const n = normalise(name);
  if (n === query || squash(n) === squash(query)) return 0;
  if (n.startsWith(query) || squash(n).startsWith(squash(query))) return 1;
  const nameWords = n.split(" ");
  if (words.every((w) => nameWords.some((nw) => nw.startsWith(w)))) return 2;
  if (squash(n).includes(squash(query))) return 3;
  return null;
}

/** The most common first (63h; Kd, 2026-12-29: "improve the listing of exercises in the libary instead of a to z"): by how many
 *  of its lifts people have logged; those with no count after them, and any two alike, A to Z. */
const byCommon = (a: PhoneLibraryEntry, b: PhoneLibraryEntry): number => (b.lifts?.count ?? -1) - (a.lifts?.count ?? -1) || a.text.en.name.localeCompare(b.text.en.name, "en");

/** What the line over the cards says of a list in this order, only where it is true of the whole list (63h's round one, H2): the
 *  most common first where two or more have a count, A to Z where none has; nothing of one exercise, nor of one counted
 *  before others that are A to Z. */
export function orderWords(shown: readonly PhoneLibraryEntry[]): "Most common first" | "A to Z" | null {
  if (shown.length < 2) return null;
  const counted = shown.filter((e) => e.lifts !== null).length;
  return counted >= 2 ? "Most common first" : counted === 0 ? "A to Z" : null;
}

/** Ranks the exercises for a search: the exercise's own name (tiers 0 to 3), then another of its names
 *  (4 to 7), then the muscles it works (main and also), its equipment or kind (8, every word of the search found there). Within a tier,
 *  the most common first. An empty search is every exercise so. */
export function searchExercises(list: readonly PhoneLibraryEntry[], search: string): PhoneLibraryEntry[] {
  const query = normalise(search);
  if (query === "") return [...list].sort(byCommon);
  const words = query.split(" ");
  // Each word as typed, and the muscle it stands for if it is one people type for a muscle.
  const forms = words.map((w) => [w, ...(MUSCLE_ALIASES[w] === undefined ? [] : [MUSCLE_ALIASES[w]])]);
  const plainMuscle = forms.every((f) => f.some((w) => PLAIN_MUSCLE_WORDS.some((p) => p.startsWith(w))));
  const ranked: { entry: PhoneLibraryEntry; tier: number }[] = [];
  for (const entry of list) {
    const own = nameTier(entry.text.en.name, query, words);
    const other = entry.text.en.otherNames.map((o) => nameTier(o, query, words)).filter((t): t is number => t !== null);
    let tier: number | null = own ?? (other.length > 0 ? 4 + Math.min(...other) : null);
    if (tier === null) {
      const about = [
        // The muscles it works; the ones that only keep the body steady would put a squat under "abs".
        ...[...entry.muscles.main, ...entry.muscles.also].flatMap((m) => {
          const { name, detail } = muscleLabel(m);
          return plainMuscle ? [name] : [name, detail ?? ""];
        }),
        ...entry.equipment.map(equipmentWord),
        kindWord(entry.kind),
      ]
        .map(normalise)
        .join(" ")
        .split(" ");
      if (forms.every((f) => f.some((w) => about.some((a) => a.startsWith(w))))) tier = 8;
    }
    if (tier !== null) ranked.push({ entry, tier });
  }
  return ranked.sort((a, b) => a.tier - b.tier || byCommon(a.entry, b.entry)).map((r) => r.entry);
}
