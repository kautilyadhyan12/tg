// Words too long for a row: the first few lines and More (a message, 44c; a post, 44d).

/** How many lines are shown whole, and how many of a longer one before More. One line more than is shown stays whole, since
 *  More would open only it. */
export interface LineRule {
  whole: number;
  shown: number;
}
/** How wide "… More" is at the end of the last line shown, at the usual text. */
export const MORE_WIDE = 54;

/** A line of words as the phone laid it out, and how wide it came out. */
export interface LaidLine {
  text: string;
  width: number;
}

/** The first lines of long words, as the phone laid them out in a box `box` wide, ending at a whole word where More needs the
 *  room; null for words that are shown whole. A short last line ("25 Dec") has the room already and loses nothing. */
export function cutToLines(lines: readonly LaidLine[], box: number, more: number, rule: LineRule): string | null {
  if (lines.length <= rule.whole) return null;
  const kept = lines.slice(0, rule.shown);
  const before = kept.slice(0, -1).map((line) => line.text).join("");
  const last = kept.at(-1);
  const words = (last?.text ?? "").trimEnd();
  const room = box - more;
  let ending = words;
  if (last !== undefined && last.width > room) {
    const letters = Array.from(words);
    const fits = letters.slice(0, Math.max(0, Math.floor((letters.length * room) / last.width))).join("");
    // Cut at a word, but a last line that is one long word (a web address) is cut inside it.
    const at = fits.lastIndexOf(" ");
    ending = at > 0 ? fits.slice(0, at) : fits;
  }
  return `${before}${ending}`.replace(/[\s,.;:–-]+$/u, "");
}
