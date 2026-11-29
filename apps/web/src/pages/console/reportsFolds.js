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

/** Past the server's hundred kinds of class, the rest are counted above and named nowhere. */
export const moreTypesLine = (more, listed) =>
  `And ${String(more)} more that ran less often, counted in the figures above. This table and its CSV list the ${String(listed)} that ran most.`;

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
