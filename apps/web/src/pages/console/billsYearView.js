// A PERSON'S BILLS AS A YEAR OF MONTHS (ROADMAP 33e-ii; spec Part 3 §17.15). Pure, so the tests read every case without a
// browser. What a bill says, which month it stands in and what a month with several says are the shared rules
// (`memberBillRules.ts` in `@app/shared`); this file finds the month to show and puts the years read since into the answer.
import { billMonth, billMonths } from '@app/shared';
import { BILL_READS } from './memberBillsView';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const yearOf = (month) => month.slice(0, 4);
const owes = (month) => month.reads === 'due' || month.reads === 'overdue';

/** What a month's box says: its one bill's own word, or with several how many say the one to act on first ("4 paid", "1 overdue"). */
export function monthSays(month) {
  const { tag, tone } = BILL_READS[month.reads];
  return { words: month.bills > 1 ? `${String(month.of)} ${tag.toLowerCase()}` : tag, tone };
}

/** The month some of a membership's months open on: the oldest with a bill still to be paid, else the newest. */
const opensOn = (months) => (months.find(owes) ?? months[months.length - 1]).month;

/** The month on view, null where there is no bill. `at`: what staff pressed, { month, period }: a period's bill wins once it
 *  is there, so a payment taken before its bill was opened is shown on that bill. Else the bill to be paid. */
export function monthOnView(billing, at) {
  const { bills, months, pay } = billing;
  if (months.length === 0) return null;
  const ofPeriod = (period) => {
    const bill = bills.find((b) => b.periodIndex === period);
    return bill === undefined ? null : billMonth(bill);
  };
  const asked = at === undefined ? null : (ofPeriod(at.period ?? null) ?? months.find((m) => m.month === at.month)?.month ?? null);
  return asked ?? ofPeriod(pay?.periodIndex ?? null) ?? opensOn(months);
}

/** The year `month` is in, as the page draws it: its twelve months, each with what it says or null, and the nearest year with
 *  bills each way: the month it opens on, and whether a bill that way is still to be paid. */
export function yearOnView(months, month) {
  const year = yearOf(month);
  const side = (list, nearest) => (nearest === undefined ? null : { year: yearOf(nearest.month), month: opensOn(list.filter((m) => yearOf(m.month) === yearOf(nearest.month))), owes: list.some(owes) });
  const before = months.filter((m) => yearOf(m.month) < year);
  const after = months.filter((m) => yearOf(m.month) > year);
  return {
    year,
    before: side(before, before[before.length - 1]),
    after: side(after, after[0]),
    months: MONTHS.map((name, i) => {
      const key = `${year}-${String(i + 1).padStart(2, '0')}`;
      const has = months.find((m) => m.month === key);
      return { month: key, name, short: name.slice(0, 3), says: has === undefined ? null : monthSays(has) };
    }),
  };
}

const inMonth = (bills, month) => bills.filter((b) => billMonth(b) === month);

/** Whether every bill of that month is among the ones held. */
export function holdsMonth(billing, month) {
  return inMonth(billing.bills, month).length === (billing.months.find((m) => m.month === month)?.bills ?? 0);
}

/** The server's answer with the years read since put in. `years`: { [membershipId]: { [year]: { of, bills } } }, `of` the
 *  answer each was read after. One read after THIS answer is the newer of the two and speaks for its whole year, its months
 *  too, so a month never says Paid over a bill it lists as owed. One read before it only adds the bills this answer left out. */
export function withYears(answer, years) {
  if (answer === null) return null;
  const memberships = answer.memberships.map((m) => {
    const read = Object.entries(years[m.id] ?? {});
    if (m.billing === null || read.length === 0) return m;
    let { bills, months } = m.billing;
    for (const [year, one] of read) {
      if (one.of === answer) {
        bills = [...bills.filter((b) => yearOf(billMonth(b)) !== year), ...one.bills];
        months = [...months.filter((x) => yearOf(x.month) !== year), ...billMonths(one.bills)];
      } else {
        const held = new Set(bills.map((b) => b.id));
        bills = [...bills, ...one.bills.filter((b) => !held.has(b.id))];
      }
    }
    bills = [...bills].sort((a, b) => b.periodIndex - a.periodIndex);
    months = [...months].sort((a, b) => (a.month < b.month ? -1 : 1));
    return { ...m, billing: { ...m.billing, bills, months } };
  });
  return { ...answer, memberships };
}

/** The years read after this answer: with `withYears`, how every bill in them stands now. One read before it is drawn while it
 *  is read again, and never asked what is still to do: what it says may be over. `reading`: years being read again
 *  ("<membership>:<year>"), kept till they have come. */
export function readSince(answer, years, reading = []) {
  const since = (id, read) => Object.fromEntries(Object.entries(read).filter(([year, one]) => one.of === answer || reading.includes(`${id}:${year}`)));
  return Object.fromEntries(Object.entries(years).map(([id, read]) => [id, since(id, read)]));
}

/** Whether the bills held for a month say what its line does: one word, and of how many. */
function agrees(billing, month) {
  const says = (one) => (one === undefined ? null : `${one.reads} ${String(one.of)} ${String(one.bills)}`);
  return says(billMonths(inMonth(billing.bills, month))[0]) === says(billing.months.find((m) => m.month === month));
}

/** The bills of the month on view, newest first, and whether they are all here: 'whole' (those read before this answer stay
 *  while they are read again, as long as they say what their month does), 'reading' or 'failed', which draws none that the newest answer does not hold.
 *  `answered`: the membership's billing as the newest answer has it; `billing` the same with the years read since;
 *  `read`: { fresh, failed } for that month's year. */
export function billsOfMonth(answered, billing, month, read) {
  if (read.fresh || holdsMonth(answered, month)) return { bills: inMonth(billing.bills, month), state: 'whole' };
  if (read.failed) return { bills: inMonth(answered.bills, month), state: 'failed' };
  return { bills: inMonth(billing.bills, month), state: agrees(billing, month) ? 'whole' : 'reading' };
}
