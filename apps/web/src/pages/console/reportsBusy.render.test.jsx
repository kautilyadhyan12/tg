// REPORTS AT THEIR BIGGEST, drawn (V10; CLAUDE.md §4, a busy day never stretches the page). Only the network
// is mocked.
//
// The worst thing the screen could do: fold a money table to its first rows and let the owner read those as all
// their products, memberships or staff. A folded table says how many it shows of how many, View all lists every
// one, and Export CSV holds every one, folded or not.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { attendanceReportFrom, membersReportFrom, moneyReportFrom } from '@app/shared';

const svc = { members: vi.fn(), attendance: vi.fn(), money: vi.fn(), paymentsSummary: vi.fn(), downloadPayments: vi.fn() };
const orgApi = { getMine: vi.fn() };
vi.mock('../../api/reportsApi', () => ({ reportsService: svc }));
vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, orgService: orgApi };
});

const Reports = (await import('./Reports')).default;
const { resetConsoleOrgs } = await import('./consoleOrgs');

const ORG = {
  id: 'g1',
  slug: 'iron-house',
  name: 'Iron House',
  staffRole: 'owner',
  privileges: ['members.read', 'members.confirm', 'reports.read', 'billing.members', 'memberships.manage', 'staff.manage'],
  timezone: 'Europe/London',
  orgType: 'gym',
  subscription: { status: 'trialing', trialEndsAt: '2099-01-01T00:00:00.000Z' },
};

const TODAY = '2026-10-20';
const MONTHS = ['2025-11', '2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10'];
const memberMonths = MONTHS.map((month) => ({ month, activeAtStart: 10, joined: 0, left: 0, leftOfStart: 0 }));
const MEMBERS = membersReportFrom({
  timezone: 'Europe/London',
  today: TODAY,
  period: '12m',
  firstListedOn: '2026-01-05',
  listChangedOn: '2026-10-03',
  activeNow: 8,
  everLeft: false,
  months: memberMonths,
  inPeriod: { joined: 0, left: 0 },
  stay: { leavers: 0, totalDays: 0 },
  leads: [],
  anyLead: false,
  yearEarlier: { joined: 0, late: 0, lateOn: null },
});
const visits = (classes) =>
  attendanceReportFrom({
    timezone: 'Europe/London',
    today: TODAY,
    period: '12m',
    firstVisitOn: null,
    days: [],
    weeks: [],
    people: 0,
    hours: [],
    hoursNoTime: 0,
    member: { members: 0, visits: 0, visitors: 0 },
    classes,
  });
const NO_CLASSES = visits({ ever: false, types: [] });

const pad = (i) => String(i).padStart(3, '0');
// The biggest the app allows: 200 products (PRODUCTS_MAX); memberships and staff have no limit, so as many.
const PRODUCTS = Array.from({ length: 200 }, (_, i) => ({ productId: `p${pad(i)}`, name: `Product ${pad(i)}`, sold: 1, minor: 100000 - i }));
const STAFF = Array.from({ length: 200 }, (_, i) => ({ userId: `u${pad(i)}`, name: `Staff ${pad(i)}`, kind: 'staff', paidMinor: 0, soldMinor: 100000 - i }));
const TYPE_MONTHS = Array.from({ length: 200 }, (_, i) => ({ typeId: `t${pad(i)}`, typeName: `Membership ${pad(i)}`, month: '2026-10', paidMinor: 100000 - i, refundedMinor: 0 }));

const money = (over = {}) => {
  const facts = {
    timezone: 'Europe/London',
    today: TODAY,
    period: '12m',
    currency: 'GBP',
    anyMembership: true,
    anySale: true,
    firstSoldOn: '2026-08-02',
    firstPaidOn: '2026-06-10',
    otherCurrency: false,
    overdueAfterDays: 7,
    held: [],
    months: TYPE_MONTHS,
    sales: [{ month: '2026-10', soldMinor: 1000, periodSoldMinor: 1000 }],
    products: PRODUCTS,
    staff: STAFF,
    owed: { currentMinor: 0, currentPeople: 0, listPeople: 0, pastMinor: 0, pastPeople: 0, overdueMinor: 0, overduePeople: 0 },
    members: { today: TODAY, firstListedOn: '2026-01-05', everLeft: false, months: memberMonths },
    yearEarlier: { paidMinor: 0, soldMinor: 0, refundedMinor: 0 },
    ...over,
  };
  return moneyReportFrom({ ...facts, months: facts.months.map((m) => ({ periodPaidMinor: m.paidMinor, periodRefundedMinor: m.refundedMinor, ...m })) });
};

const open = (at = '/console/iron-house/reports') => {
  orgApi.getMine.mockResolvedValue({ data: { orgs: [ORG], formerOrgs: [] } });
  render(
    <MemoryRouter initialEntries={[at]}>
      <Routes>
        <Route path="/console/:orgSlug/reports" element={<Reports />} />
      </Routes>
    </MemoryRouter>,
  );
};
const names = (name) =>
  within(screen.getByRole('table', { name }))
    .getAllByRole('row')
    .slice(1)
    .map((r) => r.querySelector('th').textContent);

const saved = [];
beforeEach(() => {
  resetConsoleOrgs();
  svc.members.mockResolvedValue(MEMBERS);
  svc.attendance.mockResolvedValue(NO_CLASSES);
  svc.money.mockResolvedValue(money());
  svc.paymentsSummary.mockResolvedValue({ lines: 0, transactions: 0, from: '2026-10-01', to: TODAY, totals: [] });
  saved.length = 0;
  const real = globalThis.Blob;
  vi.stubGlobal('Blob', function Blob(parts, options) {
    saved.push(parts.join(''));
    return new real(parts, options);
  });
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe('a money table at its biggest is never read as the whole of it', () => {
  it.each([
    ['money-by-product', 'Money, by product', 'products', 'Product'],
    ['money-by-membership', 'Money, by membership', 'memberships', 'Membership'],
    ['money-by-staff', 'Sales by staff', 'staff members', 'Staff'],
  ])('%s: the first 10 of 200, said; View all lists every one; Export CSV holds every one', async (testId, table, things, name) => {
    open();
    const box = within(await screen.findByTestId(testId));
    const first = Array.from({ length: 10 }, (_, i) => `${name} ${pad(i)}`);
    expect(names(table)).toEqual(first);
    expect(box.getByTestId('rows-shown').textContent).toBe(`Showing 10 of 200 ${things}. Export CSV has every one.`);

    fireEvent.click(box.getByRole('button', { name: 'Export CSV' }));
    const csv = saved.at(-1).split('\r\n').filter((line) => line !== '');
    expect(csv).toHaveLength(201);
    expect(csv[200]).toContain(`${name} 199`);

    fireEvent.click(box.getByRole('button', { name: `View all 200 ${things}` }));
    expect(names(table)).toEqual(Array.from({ length: 200 }, (_, i) => `${name} ${pad(i)}`));
    expect(box.queryByTestId('rows-shown')).toBeNull();
    // Every row is in a box that scrolls on its own, under its column names.
    expect(box.getByTestId('rows-box').className).toContain('c-rep-many');

    fireEvent.click(box.getByRole('button', { name: 'Show the first 10' }));
    expect(names(table)).toEqual(first);
  });

  it('a table of 10 or fewer lists them all, with no line and no button', async () => {
    svc.money.mockResolvedValue(money({ products: PRODUCTS.slice(0, 10), staff: STAFF.slice(0, 3), months: TYPE_MONTHS.slice(0, 1) }));
    open();
    const box = within(await screen.findByTestId('money-by-product'));
    expect(names('Money, by product')).toHaveLength(10);
    expect(box.queryByTestId('rows-shown')).toBeNull();
    expect(box.queryByRole('button', { name: /View all/ })).toBeNull();
    expect(screen.queryByTestId('rows-box')).toBeNull();
  });
});

const kinds = (n) => Array.from({ length: n }, (_, i) => ({ name: `Class ${pad(i)}`, classes: 200 - i, limitedClasses: 0, places: 0, booked: 0, bookings: 0, attended: 0, noShows: 0 }));

describe('Class by class', () => {
  it('past the hundred the server lists, never says it holds every one: 7 more are counted above and listed nowhere, folded or open', async () => {
    svc.attendance.mockResolvedValue(visits({ ever: true, types: kinds(107) }));
    open();
    const box = within(await screen.findByTestId('classes-report'));
    expect(names('Classes in the last 12 months')).toHaveLength(10);
    const rest = '7 more that ran less often are counted in the figures above, and are not in this table or its CSV.';
    expect(box.getByTestId('rows-shown').textContent).toBe(`Showing 10 of the 100 kinds of class that ran most. ${rest}`);
    expect(box.queryByText(/Export CSV has every one/)).toBeNull();
    fireEvent.click(box.getByRole('button', { name: 'Export CSV' }));
    expect(saved.at(-1).split('\r\n').filter((line) => line !== '')).toHaveLength(101);
    fireEvent.click(box.getByRole('button', { name: 'View all 100 kinds of class' }));
    expect(names('Classes in the last 12 months')).toHaveLength(100);
    expect(box.getByTestId('rows-shown').textContent).toBe(`These are the 100 kinds of class that ran most. ${rest}`);
  });

  it('under the hundred, a row is a kind of class, as the column Classes counts the times each ran', async () => {
    svc.attendance.mockResolvedValue(visits({ ever: true, types: kinds(37) }));
    open();
    const box = within(await screen.findByTestId('classes-report'));
    expect(box.getByTestId('rows-shown').textContent).toBe('Showing 10 of 37 kinds of class. Export CSV has every one.');
    fireEvent.click(box.getByRole('button', { name: 'View all 37 kinds of class' }));
    expect(names('Classes in the last 12 months')).toHaveLength(37);
    expect(box.queryByTestId('rows-shown')).toBeNull();
  });
});

describe('On this page', () => {
  it('lists every part in the page\'s order, and a part pressed comes into view lit', async () => {
    const into = vi.fn();
    Element.prototype.scrollIntoView = into;
    open();
    await screen.findByTestId('money-by-product');
    const side = within(screen.getByRole('navigation', { name: 'On this page' }));
    expect(side.getAllByRole('button').map((b) => b.textContent)).toEqual(['Members', 'Leads', 'Attendance', 'Classes', 'Money', 'Staff activity']);
    into.mockClear();
    fireEvent.click(side.getByRole('button', { name: 'Money' }));
    expect(side.getByRole('button', { name: 'Money' }).getAttribute('aria-current')).toBe('true');
    // The part itself comes into view; the lit button is kept in view in its own row as well.
    const parts = () => into.mock.contexts.filter((el) => el.tagName !== 'BUTTON').map((el) => el.id);
    expect(parts()).toEqual(['money']);
    for (const [label, id] of [
      ['Members', 'reports-members'],
      ['Leads', 'reports-leads'],
      ['Attendance', 'reports-attendance'],
      ['Classes', 'reports-classes'],
      ['Staff activity', 'reports-staff'],
    ]) {
      into.mockClear();
      fireEvent.click(side.getByRole('button', { name: label }));
      expect(parts(), label).toEqual([id]);
      expect(side.getAllByRole('button').filter((b) => b.getAttribute('aria-current') === 'true').map((b) => b.textContent)).toEqual([label]);
    }
    delete Element.prototype.scrollIntoView;
  });

  it('lights the part whose top has passed under the row as staff scroll, and the last part at the end of the page', async () => {
    const tops = { 'reports-members': -900, 'reports-leads': -400, 'reports-attendance': 90, 'reports-classes': 700, money: 1500, 'reports-staff': 2600 };
    const real = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function rect() {
      return Object.hasOwn(tops, this.id) ? { top: tops[this.id], bottom: tops[this.id] + 100, left: 0, right: 0, width: 0, height: 100 } : real.call(this);
    };
    Element.prototype.scrollIntoView = () => undefined;
    try {
      open();
      await screen.findByTestId('money-by-product');
      const side = within(screen.getByRole('navigation', { name: 'On this page' }));
      const lit = () => side.getAllByRole('button').filter((b) => b.getAttribute('aria-current') === 'true').map((b) => b.textContent);
      fireEvent.scroll(window);
      await waitFor(() => expect(lit()).toEqual(['Attendance']));
      Object.assign(tops, { 'reports-attendance': -300, 'reports-classes': 120 });
      fireEvent.scroll(window);
      await waitFor(() => expect(lit()).toEqual(['Classes']));
      // At the end of the page the short last part never reaches the top: it is lit there.
      Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 5000 });
      window.scrollY = 5000 - window.innerHeight;
      fireEvent.scroll(window);
      await waitFor(() => expect(lit()).toEqual(['Staff activity']));
      // A part pressed stays lit where the page ends before it reaches the top, until staff move the page themselves.
      fireEvent.click(side.getByRole('button', { name: 'Classes' }));
      fireEvent.scroll(window);
      await new Promise((done) => setTimeout(done, 60));
      expect(lit()).toEqual(['Classes']);
      fireEvent.wheel(window);
      fireEvent.scroll(window);
      await waitFor(() => expect(lit()).toEqual(['Staff activity']));
      // The window's own scrollbar dragged sends no wheel: the page standing elsewhere than the press left it is enough.
      fireEvent.click(side.getByRole('button', { name: 'Classes' }));
      fireEvent.scroll(window);
      await new Promise((done) => setTimeout(done, 60));
      expect(lit()).toEqual(['Classes']);
      window.scrollY = 5000 - window.innerHeight - 300;
      fireEvent.scroll(window);
      await waitFor(() => expect(lit()).toEqual(['Classes']));
      Object.assign(tops, { 'reports-classes': -200, money: 60 });
      fireEvent.scroll(window);
      await waitFor(() => expect(lit()).toEqual(['Money']));
    } finally {
      Element.prototype.getBoundingClientRect = real;
      delete Element.prototype.scrollIntoView;
      delete document.documentElement.scrollHeight;
      window.scrollY = 0;
    }
  });

  it('opened, the first part is lit, though Staff activity is on the page before the figures arrive', async () => {
    let arrive;
    svc.members.mockReturnValue(new Promise((done) => { arrive = done; }));
    const real = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function rect() {
      return this.id === 'reports-staff' ? { top: 355, bottom: 455, left: 0, right: 0, width: 0, height: 100 } : real.call(this);
    };
    try {
      open();
      await waitFor(() => expect(document.getElementById('reports-staff')).not.toBeNull());
      expect(document.getElementById('reports-members')).toBeNull();
      await new Promise((done) => setTimeout(done, 60));
      arrive(MEMBERS);
      const side = within(await screen.findByRole('navigation', { name: 'On this page' }));
      expect(side.getAllByRole('button').filter((b) => b.getAttribute('aria-current') === 'true').map((b) => b.textContent)).toEqual(['Members']);
    } finally {
      Element.prototype.getBoundingClientRect = real;
    }
  });

  it('staff who may not manage staff have no Staff activity in it', async () => {
    orgApi.getMine.mockResolvedValue({ data: { orgs: [{ ...ORG, staffRole: 'manager', privileges: ORG.privileges.filter((p) => p !== 'staff.manage') }], formerOrgs: [] } });
    render(
      <MemoryRouter initialEntries={['/console/iron-house/reports']}>
        <Routes>
          <Route path="/console/:orgSlug/reports" element={<Reports />} />
        </Routes>
      </MemoryRouter>,
    );
    const side = within(await screen.findByRole('navigation', { name: 'On this page' }));
    expect(side.getAllByRole('button').map((b) => b.textContent)).toEqual(['Members', 'Leads', 'Attendance', 'Classes', 'Money']);
  });
});

describe('Export payments opened from Payments overview', () => {
  it('is open already, on the days the page shows', async () => {
    open('/console/iron-house/reports#export-payments');
    const box = within(await screen.findByRole('region', { name: 'Export payments' }));
    await waitFor(() => expect(svc.paymentsSummary).toHaveBeenCalledWith('g1', { from: '2025-11-01', to: TODAY }));
    expect(box.getByRole('button', { name: 'Export' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Export payments' })).toBeNull();
    // Export and Cancel sit in the bar kept at the foot of the window while the box is on it.
    expect(box.getByRole('button', { name: 'Export' }).parentElement.className).toContain('c-box-foot');
    expect(box.getByRole('button', { name: 'Cancel' }).parentElement.className).toContain('c-box-foot');
  });

  it('opened from Reports itself, it waits for its button, then opens in its place and comes into view', async () => {
    const into = vi.fn();
    Element.prototype.scrollIntoView = into;
    try {
      open();
      await screen.findByTestId('money-by-product');
      expect(screen.queryByRole('region', { name: 'Export payments' })).toBeNull();
      into.mockClear();
      fireEvent.click(screen.getByRole('button', { name: 'Export payments' }));
      const box = screen.getByRole('region', { name: 'Export payments' });
      const at = into.mock.contexts.indexOf(box);
      expect(at).toBeGreaterThanOrEqual(0);
      expect(into.mock.calls[at][0]).toEqual({ block: 'nearest' });
    } finally {
      delete Element.prototype.scrollIntoView;
    }
  });
});
