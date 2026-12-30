// The year of months a membership's Bills draws (ROADMAP 33e-ii). The worst it could do: say Paid over a bill that is owed, or
// open on a month that hides it. What a bill says and what a month with several says have their own table in `@app/shared`
// (`memberBillMonths.test.ts`); here, which month is on view, the years around it, and the years read since put in.
import { describe, expect, it } from 'vitest';
import { MEMBER_BILL_READS, billMonths } from '@app/shared';
import { billsOfMonth, holdsMonth, monthOnView, monthSays, readSince, withYears, yearOnView } from './billsYearView';

const bill = (periodIndex, from, state = 'paid', over = {}) => ({ id: `bill-${String(periodIndex)}`, periodIndex, covers: { from, to: from }, dueOn: from, state, refundedMinor: 0, payments: [], ...over });
const billing = (bills, over = {}) => ({ bills: [...bills].sort((a, b) => b.periodIndex - a.periodIndex), months: billMonths(bills), pay: null, ...over });
const pay = (periodIndex) => ({ periodIndex });

/** Weekly from 3 November 2025: two years, the last two weeks of December owed. */
const WEEKS = ['2025-11-03', '2025-11-10', '2025-12-01', '2025-12-22', '2025-12-29', '2026-01-05', '2026-01-12'];
const weekly = WEEKS.map((from, i) => bill(i, from, i === 3 || i === 4 ? 'overdue' : 'paid'));

describe('what a month says', () => {
  it('its one bill’s own word, and with several how many say the one to act on first', () => {
    const says = (reads, bills, of) => monthSays({ month: '2026-08', bills, reads, of }).words;
    expect(MEMBER_BILL_READS.map((reads) => [says(reads, 1, 1), says(reads, 4, 2)])).toEqual([
      ['Overdue', '2 overdue'],
      ['Due', '2 due'],
      ['Refund pending', '2 refund pending'],
      ['Chargeback lost', '2 chargeback lost'],
      ['Refunded', '2 refunded'],
      ['Part refunded', '2 part refunded'],
      ['Paid', '2 paid'],
      ['Voided', '2 voided'],
    ]);
  });

  it('only a paid month is green, and only an owed one orange or red', () => {
    const tone = (reads) => monthSays({ month: '2026-08', bills: 1, reads, of: 1 }).tone;
    expect(Object.fromEntries(MEMBER_BILL_READS.map((r) => [r, tone(r)]))).toEqual({
      overdue: 'red',
      due: 'orange',
      refund_pending: 'soft',
      chargeback_lost: 'soft',
      refunded: 'soft',
      part_refunded: 'soft',
      paid: 'green',
      void: 'plain',
    });
  });
});

describe('the month on view', () => {
  it('opens on the bill to be paid, else on the oldest owed, else on the newest', () => {
    expect(monthOnView(billing(weekly, { pay: pay(3) }), undefined)).toBe('2025-12');
    expect(monthOnView(billing(weekly), undefined)).toBe('2025-12');
    expect(monthOnView(billing(weekly.map((b) => ({ ...b, state: 'paid' }))), undefined)).toBe('2026-01');
    // Paid up: the next payment has no bill yet, so the newest one is on view.
    expect(monthOnView(billing([bill(0, '2026-01-05')], { pay: pay(1) }), undefined)).toBe('2026-01');
    expect(monthOnView(billing([]), undefined)).toBeNull();
  });

  it('is the one pressed, and the one of a period paid for once its bill is there', () => {
    const now = billing(weekly, { pay: pay(3) });
    expect(monthOnView(now, { month: '2025-11', period: null })).toBe('2025-11');
    expect(monthOnView(now, { month: '2025-11', period: 5 })).toBe('2026-01');
    // Not opened yet: the month staff were on stays.
    expect(monthOnView(now, { month: '2025-11', period: 9 })).toBe('2025-11');
    // A month that has no bill any more is never on view, empty.
    expect(monthOnView(now, { month: '2024-01', period: null })).toBe('2025-12');
  });
});

describe('the year on view and those beside it', () => {
  const months = billMonths([bill(0, '2023-05-01'), bill(1, '2023-06-01', 'overdue'), bill(2, '2023-07-01'), bill(3, '2025-02-01'), bill(4, '2025-03-01'), bill(5, '2026-01-01')]);

  it('twelve months, each with what it says; the ones with no bill say nothing', () => {
    const view = yearOnView(months, '2025-03');
    expect(view.year).toBe('2025');
    expect(view.months.map((m) => m.short).join(' ')).toBe('Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec');
    expect(view.months.filter((m) => m.says !== null).map((m) => [m.month, m.name, m.says.words])).toEqual([
      ['2025-02', 'February', 'Paid'],
      ['2025-03', 'March', 'Paid'],
    ]);
  });

  it('an arrow goes to the nearest year with bills, past an empty one, and opens what is owed there, else its newest', () => {
    expect(yearOnView(months, '2025-03')).toMatchObject({ before: { year: '2023', month: '2023-06' }, after: { year: '2026', month: '2026-01' } });
    expect(yearOnView(months, '2026-01')).toMatchObject({ before: { year: '2025', month: '2025-03' }, after: null });
    expect(yearOnView(months, '2023-05').before).toBeNull();
  });

  it('the dot is for a bill still to be paid anywhere that way, not only in the next year', () => {
    expect(yearOnView(months, '2026-01').before.owes).toBe(true);
    expect(yearOnView(months, '2025-03')).toMatchObject({ before: { owes: true }, after: { owes: false } });
    expect(yearOnView(months, '2023-05').after.owes).toBe(false);
  });
});

describe('the years read since, put into the answer', () => {
  const M = 'm-1';
  /** The page is sent the newest two of the weekly bills, and every month. */
  const answer = (states = weekly) => ({ today: '2026-01-20', memberships: [{ id: M, billing: { ...billing(states), bills: billing(states).bills.slice(0, 2), billsNotShown: 5 } }, { id: 'm-2', billing: null }] });
  const in2025 = (states = weekly) => billing(states).bills.filter((b) => b.covers.from.startsWith('2025'));
  const idsOf = (m) => m.billing.bills.map((b) => b.periodIndex);

  it('one read after this answer adds its bills, and the months still agree with every bill', () => {
    const now = answer();
    const shown = withYears(now, { [M]: { 2025: { of: now, bills: in2025() } } });
    expect(idsOf(shown.memberships[0])).toEqual([6, 5, 4, 3, 2, 1, 0]);
    expect(shown.memberships[0].billing.months).toEqual(billMonths(weekly));
    expect(shown.memberships[1].billing).toBeNull();
    // Nothing read: the answer itself.
    expect(withYears(now, {}).memberships[0]).toBe(now.memberships[0]);
    expect(withYears(null, {})).toBeNull();
  });

  it('the worst thing: the year read last says a bill is owed that the page still had as paid, and its month says so', () => {
    const before = answer(weekly.map((b) => ({ ...b, state: 'paid' })));
    expect(before.memberships[0].billing.months.map((m) => m.reads)).toEqual(['paid', 'paid', 'paid']);
    const shown = withYears(before, { [M]: { 2025: { of: before, bills: in2025() } } }).memberships[0].billing;
    expect(shown.months.find((m) => m.month === '2025-12')).toEqual({ month: '2025-12', bills: 3, reads: 'overdue', of: 2 });
    expect(shown.bills.filter((b) => b.state === 'overdue')).toHaveLength(2);
  });

  it('and one read before this answer never speaks over it: its months and its own bills are the answer’s', () => {
    const now = answer();
    const old = weekly.map((b) => ({ ...b, state: 'paid', stale: true }));
    const shown = withYears(now, { [M]: { 2025: { of: {}, bills: in2025(old) }, 2026: { of: {}, bills: old.slice(5).reverse() } } }).memberships[0].billing;
    expect(shown.months).toEqual(billMonths(weekly));
    expect(shown.bills.filter((b) => b.stale === true).map((b) => b.periodIndex)).toEqual([4, 3, 2, 1, 0]);
  });

  it('what stands now is this answer and the years read after it: an old copy is only drawn, never asked what is still to do', () => {
    const now = answer();
    const years = { [M]: { 2025: { of: {}, bills: in2025() }, 2026: { of: now, bills: billing(weekly).bills.slice(0, 2) } }, 'm-3': { 2025: { of: {}, bills: [] } } };
    expect(readSince(now, years)).toEqual({ [M]: { 2026: years[M][2026] }, 'm-3': {} });
    expect(idsOf(withYears(now, readSince(now, years)).memberships[0])).toEqual([6, 5]);
    expect(idsOf(withYears(now, years).memberships[0])).toEqual([6, 5, 4, 3, 2, 1, 0]);
    expect(readSince(null, years)).toEqual({ [M]: {}, 'm-3': {} });
    // A year being read again is kept till it has come; no other is, nor another membership's of the same year.
    expect(readSince(now, years, [`${M}:2025`])).toEqual({ [M]: years[M], 'm-3': {} });
  });

  it('a month not all sent is read; until then nothing says its bills are all here', () => {
    const now = answer();
    const sent = now.memberships[0].billing;
    expect(holdsMonth(sent, '2026-01')).toBe(true);
    expect(holdsMonth(sent, '2025-12')).toBe(false);
    const read = (years, failed = false) => {
      const shown = withYears(now, { [M]: years }).memberships[0].billing;
      const { bills, state } = billsOfMonth(sent, shown, '2025-12', { fresh: years[2025]?.of === now, failed });
      return [bills.map((b) => b.periodIndex), state];
    };
    expect(read({})).toEqual([[], 'reading']);
    expect(read({ 2025: { of: now, bills: in2025() } })).toEqual([[4, 3, 2], 'whole']);
    // Read before this answer: they stay while they are read again, and go if that fails.
    expect(read({ 2025: { of: {}, bills: in2025() } })).toEqual([[4, 3, 2], 'whole']);
    expect(read({ 2025: { of: {}, bills: in2025() } }, true)).toEqual([[], 'failed']);
    // Their month says something else by now: they are loading, not all here.
    expect(read({ 2025: { of: {}, bills: in2025(weekly.map((b) => ({ ...b, state: 'refunded' }))) } })).toEqual([[4, 3, 2], 'reading']);
    // One paid early since makes them too few: said, never drawn as all of them.
    expect(read({ 2025: { of: {}, bills: in2025().slice(1) } })).toEqual([[3, 2], 'reading']);
  });
});
