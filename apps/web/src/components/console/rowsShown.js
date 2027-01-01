/** How many rows of a long list are shown. `all`: null until its button is pressed, true for all of them, false after View
 *  fewer. Until it is pressed, the row a sentence was just said on (`saidAt`) counts too, so the sentence is in sight. */
export function rowsShown(all, first, saidAt = -1) {
  if (all === true) return Infinity;
  return all === false ? first : Math.max(first, saidAt + 1);
}
