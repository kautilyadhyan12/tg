// The search over a list of lines (33d-ii): classes, memberships. The whole list is on the page
// already, so it is done here and asks the server nothing.

/** A list longer than this has a search box. */
export const SEARCH_PAST = 10;

const words = (text) => text.toLowerCase().split(/\s+/).filter((w) => w !== '');

/** Whether every word typed is in one of `texts`, whatever the capitals. Nothing typed matches everything. */
export function lineMatches(texts, query) {
  const all = texts.filter((t) => typeof t === 'string').join(' ').toLowerCase();
  return words(query).every((w) => all.includes(w));
}
