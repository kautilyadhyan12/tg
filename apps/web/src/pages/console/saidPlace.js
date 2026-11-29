/** Where a sentence about a row goes once the row may be gone (removed, kept off a list, moved to the top): in
 *  the row while it is still at its place, and otherwise at the place it had. `rows`: the ids as now drawn. */
export function saidPlace(said, rows) {
  if (said === null) return { inRow: null, at: -1 };
  const now = rows.indexOf(said.id);
  if (said.inRow && now !== -1) return { inRow: said.id, at: -1 };
  return { inRow: null, at: Math.min(Math.max(said.index, 0), rows.length) };
}
