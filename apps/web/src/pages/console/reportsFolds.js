// REPORTS' LONG TABLES AND PARTS (V10): how many rows a table lists before View all, the words that say so,
// and the parts the side list On this page names.
import { WEEK_ROWS_SHOWN } from './reportsAttendanceView';

/** How many rows a table that can grow (classes, memberships, products, staff) lists before
 *  View all. */
export const ROWS_FIRST = 10;

/** The fold for a table of `things` (memberships, products…): the first ten, then View all. */
export const foldOf = (things) => ({
  first: ROWS_FIRST,
  shown: (n) => `Showing ${String(ROWS_FIRST)} of ${String(n)} ${things}. Export CSV has every one.`,
  all: (n) => `View all ${String(n)} ${things}`,
  fewer: `Show the first ${String(ROWS_FIRST)}`,
});

/** Weeks: the newest twelve, then View all. */
export const WEEKS_FOLD = {
  first: WEEK_ROWS_SHOWN,
  shown: (n) => `Showing the newest ${String(WEEK_ROWS_SHOWN)} of ${String(n)} weeks.`,
  all: (n) => `View all ${String(n)} weeks`,
  fewer: `Show the newest ${String(WEEK_ROWS_SHOWN)} weeks`,
};

/** Class by class: a row is a kind of class, as the column Classes counts the times each ran. Past the server's
 *  hundred, the rest are counted in the figures above and are in neither the table nor its CSV, folded or open. */
export function classesFold(more) {
  if (more === 0) return foldOf('kinds of class');
  const rest = `${String(more)} more that ran less often are counted in the figures above, and are not in this table or its CSV.`;
  return {
    first: ROWS_FIRST,
    shown: (n) => `Showing ${String(ROWS_FIRST)} of the ${String(n)} kinds of class that ran most. ${rest}`,
    allShown: (n) => `These are the ${String(n)} kinds of class that ran most. ${rest}`,
    all: (n) => `View all ${String(n)} kinds of class`,
    fewer: `Show the first ${String(ROWS_FIRST)}`,
  };
}

/** The parts of the page, in its order, for the side list On this page. */
export function reportParts(words, owner) {
  const parts = [
    { id: 'reports-members', label: words.peopleCap },
    { id: 'reports-leads', label: 'Leads' },
    { id: 'reports-attendance', label: 'Attendance' },
    { id: 'reports-classes', label: 'Classes' },
    { id: 'money', label: 'Money' },
  ];
  return owner ? [...parts, { id: 'reports-staff', label: 'Staff activity' }] : parts;
}
