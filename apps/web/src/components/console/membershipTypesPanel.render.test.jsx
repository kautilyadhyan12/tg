// The Memberships page, as somebody who may change it sees it (spec Part 3 §13.1;
// ROADMAP 17a-i; a page of its own, drawn open, since 23c-i).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SUPPORTED_COUNTRIES, memberCurrencyForCountry } from '@app/shared';
import { linesOf, pickLine, pickedLine } from '../../test-pickers';

vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    orgService: {
      getMembershipTypes: vi.fn(),
      // The Bills card under the price list has its own tests (`memberBills.render.test.jsx`).
      getBillSettings: vi.fn(() => new Promise(() => undefined)),
      createMembershipType: vi.fn(),
      updateMembershipType: vi.fn(),
      archiveMembershipType: vi.fn(),
      restoreMembershipType: vi.fn(),
      previewRenewalReminder: vi.fn(),
      previewPriceRaise: vi.fn(() => Promise.resolve({ data: { currency: 'GBP', people: [] } })),
      // The list's own words (17a-iii) have their own test: none here.
      getMembershipWords: vi.fn(() => Promise.resolve({ data: { words: [], types: [] } })),
      // The Payments box, for Sell in the app (18k-i): not answered unless a test says, so nothing is said of Square.
      getGymPayments: vi.fn(() => new Promise(() => undefined)),
    },
  };
});

const { orgService } = await import('../../api/orgsApi');
const MembershipTypesPanel = (await import('./MembershipTypesPanel')).default;
const { readOnlyNote } = await import('../../pages/console/billingView');

const ORG = { id: '11111111-1111-4111-8111-111111111111', orgType: 'gym' };
const YOGA = { id: '33333333-3333-4333-8333-000000000001', name: 'Yoga' };
const SPIN = { id: '33333333-3333-4333-8333-000000000002', name: 'Spin' };

let n = 0;
const type = (over = {}) => ({
  id: `22222222-2222-4222-8222-${String(n++).padStart(12, '0')}`,
  name: 'Gold Monthly',
  description: null,
  kind: 'recurring',
  priceMinor: 4999,
  currency: 'GBP',
  termCount: 1,
  termUnit: 'month',
  packClasses: null,
  packDays: null,
  access: 'all_classes',
  bookingsLimit: null,
  bookingsPeriod: null,
  classTypes: null,
  archivedAt: null,
  updatedAt: '2026-10-04T09:00:00.000Z',
  ...over,
});
const listOf = (over = {}) => ({ currency: 'GBP', types: [], archived: [], archivedTotal: 0, classChoices: [], ...over });

function open(list, { readOnly = false, org = ORG } = {}) {
  orgService.getMembershipTypes.mockResolvedValue({ data: list });
  render(<MembershipTypesPanel org={org} readOnly={readOnly} />);
}

const type_ = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('the list says what is there', () => {
  it('nothing yet, then how many', async () => {
    orgService.getMembershipTypes.mockResolvedValue({ data: listOf() });
    render(<MembershipTypesPanel org={ORG} readOnly={false} />);
    expect(await screen.findByText('Nothing for sale yet')).toBeTruthy();
    cleanup();
    orgService.getMembershipTypes.mockResolvedValue({ data: listOf({ types: [type(), type({ name: 'Silver' })] }) });
    render(<MembershipTypesPanel org={ORG} readOnly={false} />);
    expect(await screen.findByText('2 membership types')).toBeTruthy();
  });

  it('a failed read says so, never an empty list, and Try again reads again', async () => {
    orgService.getMembershipTypes
      .mockRejectedValueOnce({ response: { status: 500, data: {} } })
      .mockResolvedValueOnce({ data: listOf() });
    render(<MembershipTypesPanel org={ORG} readOnly={false} />);
    expect(await screen.findByText("We couldn't load your membership types.")).toBeTruthy();
    expect(screen.queryByText(/You haven't added anything yet/)).toBeNull();
    expect(screen.queryByText('Add a membership type')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText(/You haven't added anything yet/)).toBeTruthy();
  });
});

// Kd, 2026-12-30: "New prices are in Indian rupees (₹) it will show to outside india ?". Each business reads its own
// country's money, for every country a business can be in.
describe('the money new prices are in', () => {
  it.each([
    ['US', 'US dollars ($)'],
    ['IN', 'Indian rupees (₹)'],
    ['CA', 'Canadian dollars ($)'],
    ['GB', 'British pounds (£)'],
    ['IE', 'euros (€)'],
    ['FR', 'euros (€)'],
    ['ES', 'euros (€)'],
    ['AU', 'Australian dollars ($)'],
    ['JP', 'Japanese yen (¥)'],
  ])('a business in %s reads %s', async (country, money) => {
    expect(SUPPORTED_COUNTRIES).toHaveLength(9);
    open(listOf({ currency: memberCurrencyForCountry(country), types: [type({})] }));
    expect((await screen.findByText(/New prices are in/)).textContent).toContain(`New prices are in ${money}.`);
  });

  it('says nothing about money while the business has no country', async () => {
    open(listOf({ currency: null, types: [type({})] }));
    expect(await screen.findAllByRole('listitem')).toHaveLength(1);
    expect(screen.queryByText(/New prices are in/)).toBeNull();
  });
});

describe('the list', () => {
  it('shows each type with its kind, its price in its own money, and what it includes', async () => {
    open(
      listOf({
        types: [
          type({ name: 'Day pass', kind: 'pack', termCount: null, termUnit: null, packClasses: 1, packDays: 1, priceMinor: 1500 }),
          type({ name: 'Gold Monthly', description: 'Small groups', access: 'limited', bookingsLimit: 8, bookingsPeriod: 'month', classTypes: [YOGA] }),
          type({ name: 'Old dollars', currency: 'USD', priceMinor: 2000 }),
        ],
      }),
    );
    expect(await screen.findByText('New prices are in British pounds (£).', { exact: false })).toBeTruthy();
    const rows = screen.getAllByRole('listitem');
    expect(within(rows[0]).getByText('Day pass', { selector: 'span.c-w6' })).toBeTruthy();
    expect(within(rows[0]).getByText('£15.00')).toBeTruthy();
    expect(within(rows[0]).getByText('1 visit, on the day')).toBeTruthy();
    expect(within(rows[1]).getByText('Recurring')).toBeTruthy();
    expect(within(rows[1]).getByText('£49.99 every month')).toBeTruthy();
    expect(within(rows[1]).getByText('8 classes a month · only Yoga')).toBeTruthy();
    expect(within(rows[1]).getByText('Small groups')).toBeTruthy();
    // A type made while the gym was in another country keeps that money.
    expect(within(rows[2]).getByText('$20.00 every month')).toBeTruthy();
  });

  // 33d-ii: each membership is a line. The worst thing a shorter line could do is lose what it said or a button on it.
  it('several are a line each: Edit and Archive on it, the rest one press away, and what needs doing never hidden', async () => {
    open(
      listOf({
        types: [
          type({ name: 'Gold Monthly', description: 'Small groups', access: 'limited', bookingsLimit: 8, bookingsPeriod: 'month', classTypes: [YOGA] }),
          type({ name: 'Silver', description: 'Mornings only' }),
        ],
      }),
    );
    const gold = await screen.findByRole('button', { name: 'Gold Monthly' });
    expect(gold.getAttribute('aria-expanded')).toBe('false');
    const inside = document.getElementById(gold.getAttribute('aria-controls'));
    expect(inside.hidden).toBe(true);
    expect(within(inside).getByText('Small groups')).toBeTruthy();
    expect(within(inside).getByText('8 classes a month · only Yoga')).toBeTruthy();
    for (const name of ['Edit Gold Monthly', 'Archive Gold Monthly', 'Edit Silver', 'Archive Silver']) expect(screen.getByRole('button', { name }), name).toBeTruthy();
    fireEvent.click(gold);
    expect(gold.getAttribute('aria-expanded')).toBe('true');
    expect(inside.hidden).toBe(false);
    expect(screen.getByRole('button', { name: 'Silver' }).getAttribute('aria-expanded')).toBe('false');
    // Archive asks on the line, open or closed.
    fireEvent.click(screen.getByRole('button', { name: 'Archive Silver' }));
    expect(screen.getByText(/^Archive Silver\? It leaves your price list/)).toBeTruthy();
  });

  it('a list of one starts open; past ten there is a search by name, words or kind, and ten have none', async () => {
    open(listOf({ types: [type({ name: 'Gold Monthly' })] }));
    expect((await screen.findByRole('button', { name: 'Gold Monthly' })).getAttribute('aria-expanded')).toBe('true');
    cleanup();
    const many = (n) => Array.from({ length: n }, (_, i) => type({ name: `Plan ${String(i + 1)}`, description: i === 3 ? 'Swimming pool' : null }));
    open(listOf({ types: many(10) }));
    await screen.findByRole('button', { name: 'Plan 1' });
    expect(screen.queryByRole('searchbox')).toBeNull();
    cleanup();
    open(listOf({ types: many(11) }));
    const search = await screen.findByRole('searchbox', { name: 'Search your memberships' });
    const names = () => screen.queryAllByTestId('membership-type-row').map((row) => within(row).getByRole('button', { name: /^Plan \d+$/ }).textContent);
    expect(names()).toHaveLength(11);
    fireEvent.change(search, { target: { value: 'pool' } });
    expect(names()).toEqual(['Plan 4']);
    fireEvent.change(search, { target: { value: 'yearly' } });
    expect(names()).toEqual([]);
    expect(screen.getByText('No memberships match.')).toBeTruthy();
  });

  it('a line ticked in Your website says On your website (Q1)', async () => {
    open(listOf({ types: [type({ name: 'Gold Monthly', shownOnPage: true }), type({ name: 'Silver', shownOnPage: false })] }));
    await screen.findByText('Silver', { selector: 'span.c-w6' });
    const rows = screen.getAllByRole('listitem');
    expect(within(rows[0]).getByText('On your website')).toBeTruthy();
    expect(within(rows[1]).queryByText('On your website')).toBeNull();
    expect(screen.queryByTestId('website-not-showing')).toBeNull();
  });

  // Q3 round one, H1: Memberships and Your website give one answer. A website not published, or with Memberships hidden,
  // shows visitors none of the lines ticked for it.
  const drawAs = (list, staffRole) =>
    render(
      <MemoryRouter>
        <MembershipTypesPanel org={{ ...ORG, slug: 'iron-house', staffRole }} readOnly={false} />
      </MemoryRouter>,
    );
  it.each([
    ['not_published', 'Your website is not published, so visitors don’t see the memberships ticked for it.', 'The owner can publish it in Your website.'],
    ['memberships_hidden', 'Memberships is hidden on your website, so visitors don’t see the memberships ticked for it.', 'The owner can show it again in Your website.'],
  ])('a website %s: a ticked line never reads On your website, and the page says why, with the way to Your website', async (website, why, ask) => {
    const list = listOf({ website, types: [type({ name: 'Gold Monthly', shownOnPage: true }), type({ name: 'Silver', shownOnPage: false })] });
    orgService.getMembershipTypes.mockResolvedValue({ data: list });
    drawAs(list, 'owner');
    const rows = await screen.findAllByRole('listitem');
    expect(screen.queryByText('On your website')).toBeNull();
    expect(within(rows[0]).getByText('Ticked for your website')).toBeTruthy();
    expect(within(rows[1]).queryByText('Ticked for your website')).toBeNull();
    const box = screen.getByTestId('website-not-showing');
    expect(within(box).getByText(why)).toBeTruthy();
    expect(within(box).getByRole('link', { name: 'Open Your website' }).getAttribute('href')).toBe('/console/iron-house/page');
    cleanup();
    // Staff who cannot change the website are told who can, with no button.
    orgService.getMembershipTypes.mockResolvedValue({ data: list });
    drawAs(list, 'manager');
    const box2 = await screen.findByTestId('website-not-showing');
    expect(within(box2).queryByRole('link')).toBeNull();
    expect(within(box2).getByText(ask)).toBeTruthy();
  });

  it('nothing ticked for the website: nothing said about it, live or not', async () => {
    open(listOf({ website: 'not_published', types: [type({ name: 'Silver', shownOnPage: false })] }));
    await screen.findByText('Silver', { selector: 'span.c-w6' });
    expect(screen.queryByTestId('website-not-showing')).toBeNull();
    expect(screen.queryByText(/your website/i)).toBeNull();
  });
});

describe('which agreement each line is signed with (18u-ii-a)', () => {
  const PACK_TERMS = { id: '55555555-5555-4555-8555-000000000001', name: 'Class pack terms' };
  it('says nothing where the business has only its main agreement', async () => {
    open(listOf({ types: [type({ name: 'Gold Monthly' })] }));
    await screen.findByText('Gold Monthly', { selector: 'span.c-w6' });
    expect(screen.queryByText(/^Agreement: /)).toBeNull();
  });

  it("names each line's agreement once there are others, and Open agreement opens that one in Settings", async () => {
    orgService.getMembershipTypes.mockResolvedValue({
      data: listOf({ types: [type({ name: '10-class pack', agreementId: PACK_TERMS.id }), type({ name: 'Gold Monthly' })], agreements: [PACK_TERMS], defaultAgreement: 'in_use' }),
    });
    render(
      <MemoryRouter>
        <MembershipTypesPanel org={{ ...ORG, slug: 'iron-house', staffRole: 'owner' }} readOnly={false} />
      </MemoryRouter>,
    );
    const rows = await screen.findAllByRole('listitem');
    expect(within(rows[0]).getByText('Agreement: Class pack terms')).toBeTruthy();
    expect(within(rows[1]).getByText('Agreement: Default agreement')).toBeTruthy();
    for (const name of ['10-class pack', 'Gold Monthly']) fireEvent.click(screen.getByRole('button', { name }));
    expect(within(rows[0]).getByRole('link', { name: 'Open the agreement for 10-class pack' }).getAttribute('href')).toBe(`/console/iron-house/settings#agreement-${PACK_TERMS.id}`);
    expect(within(rows[1]).getByRole('link', { name: 'Open the agreement for Gold Monthly' }).getAttribute('href')).toBe('/console/iron-house/settings#membership-agreement');
  });

  it('staff who cannot change Settings read the line with no button', async () => {
    orgService.getMembershipTypes.mockResolvedValue({ data: listOf({ types: [type({ name: '10-class pack', agreementId: PACK_TERMS.id })], agreements: [PACK_TERMS] }) });
    render(
      <MemoryRouter>
        <MembershipTypesPanel org={{ ...ORG, slug: 'iron-house', privileges: ['memberships.manage'] }} readOnly={false} />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Agreement: Class pack terms')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Open the agreement/ })).toBeNull();
  });
});

describe('adding a type', () => {
  // Every counted number on the form (33c-ii). Each row: the number's name, what is pressed to bring it up, and a good number.
  const NUMBERS = [
    ['Charged every', () => undefined, '2'],
    ['How many payments the minimum term runs for', () => pickLine('Minimum term', 'A minimum term'), '12'],
    ['Notice to cancel', () => undefined, '30'],
    ['Cooling-off period', () => undefined, '3'],
    ['How many classes', () => pickLine('Classes', 'A limit on classes'), '8'],
    [
      'How many sessions',
      () => {
        fireEvent.click(screen.getByRole('checkbox', { name: /Includes personal training/ }));
        pickLine('Personal training sessions', 'A limit on sessions');
      },
      '4',
    ],
    ['Classes in the pack', () => fireEvent.click(screen.getByRole('radio', { name: /^Class pack/ })), '10'],
    ['Days to use them in', () => fireEvent.click(screen.getByRole('radio', { name: /^Class pack/ })), '90'],
  ];
  it.each(NUMBERS.flatMap(([name, bring, good]) => ['1.5', '-5', '0', '1e1'].map((typed) => [name, typed, bring, good])))(
    '%s typed as %j is refused and marked, and nothing is saved until it is put right',
    async (name, typed, bring, good) => {
      orgService.createMembershipType.mockReturnValue(new Promise(() => undefined));
      open(listOf());
      fireEvent.click(await screen.findByRole('button', { name: 'Add a membership type' }));
      type_('Name', 'Gold Monthly');
      type_('Price (£)', '49.99');
      bring();
      type_(name, typed);
      fireEvent.click(screen.getByRole('button', { name: 'Add membership type' }));
      expect(screen.getByLabelText(name).value).toBe(typed);
      expect(screen.getByLabelText(name).getAttribute('aria-invalid')).toBe('true');
      expect(orgService.createMembershipType).not.toHaveBeenCalled();
      type_(name, good);
      fireEvent.click(screen.getByRole('button', { name: 'Add membership type' }));
      await waitFor(() => expect(orgService.createMembershipType).toHaveBeenCalledTimes(1));
      expect(Object.values(orgService.createMembershipType.mock.calls[0][1])).toContain(Number(good));
    },
  );

  it('a notice to cancel (18v-ii-a): typed in days, said under the box, sent with the type and shown on its row', async () => {
    orgService.createMembershipType.mockResolvedValue({ data: listOf({ types: [type({ name: 'Gold Monthly', noticeDays: 30 })] }) });
    open(listOf());
    fireEvent.click(await screen.findByRole('button', { name: 'Add a membership type' }));
    type_('Name', 'Gold Monthly');
    type_('Price (£)', '49.99');
    expect(screen.getByText('Leave empty for no notice: members can stop at the end of what they have paid.')).toBeTruthy();
    type_('Notice to cancel', '30');
    expect(screen.getByText("Members who cancel give 30 days' notice: they stay, and pay, to the end of the payment period it ends in.")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add membership type' }));
    await waitFor(() => expect(orgService.createMembershipType).toHaveBeenCalledTimes(1));
    expect(orgService.createMembershipType.mock.calls[0][1]).toMatchObject({ kind: 'recurring', noticeDays: 30 });
    expect(await screen.findByText('Notice to cancel: 30 days')).toBeTruthy();
  });

  it('a cooling-off period (18v-iii): typed in days on any kind, said under the box, refused on a free line, and shown on its row', async () => {
    orgService.createMembershipType.mockResolvedValue({ data: listOf({ types: [type({ name: 'Gold Monthly', coolingOffDays: 3 })] }) });
    open(listOf());
    fireEvent.click(await screen.findByRole('button', { name: 'Add a membership type' }));
    type_('Name', 'Gold Monthly');
    type_('Price (£)', '0');
    expect(screen.getByText('Days after they sign in which members can cancel with a full refund. Weekends count. Leave empty for none.')).toBeTruthy();
    type_('Cooling-off period', '3');
    expect(screen.getByText('For 3 days after they sign, members can cancel with a full refund. Weekends count.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add membership type' }));
    expect(await screen.findByText('A free membership has no cooling-off period. Leave it empty.')).toBeTruthy();
    expect(orgService.createMembershipType).not.toHaveBeenCalled();
    type_('Price (£)', '49.99');
    fireEvent.click(screen.getByRole('button', { name: 'Add membership type' }));
    await waitFor(() => expect(orgService.createMembershipType).toHaveBeenCalledTimes(1));
    expect(orgService.createMembershipType.mock.calls[0][1]).toMatchObject({ kind: 'recurring', priceMinor: 4999, coolingOffDays: 3 });
    expect(await screen.findByText('Cooling-off period: 3 days')).toBeTruthy();
  });

  it('a contract (18v-i): its boxes appear when chosen, say how long it runs, and are sent with the type', async () => {
    orgService.createMembershipType.mockResolvedValue({ data: listOf({ types: [type({ name: 'Gold 12 months', contractPeriods: 12, contractThen: 'ends' })] }) });
    open(listOf());
    fireEvent.click(await screen.findByRole('button', { name: 'Add a membership type' }));
    type_('Name', 'Gold 12 months');
    type_('Price (£)', '49.99');
    expect(screen.getByText('Members can cancel at any time.')).toBeTruthy();
    pickLine('Minimum term', 'A minimum term');
    pickLine('After the minimum term', 'it ends');
    expect(screen.getByText('They stay 12 months, then it ends.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add membership type' }));
    await waitFor(() => expect(orgService.createMembershipType).toHaveBeenCalledTimes(1));
    expect(orgService.createMembershipType.mock.calls[0][1]).toMatchObject({ kind: 'recurring', contractPeriods: 12, contractThen: 'ends' });
    expect(await screen.findByText('Minimum term: 12 months, then it ends')).toBeTruthy();
  });

  it('an early cancellation fee (18v-ii-b): its box comes with a minimum term only, is sent in minor units, and shows on its row', async () => {
    orgService.createMembershipType.mockResolvedValue({ data: listOf({ types: [type({ name: 'Gold 12 months', contractPeriods: 12, contractThen: 'renews', leaveFeeMinor: 9900 })] }) });
    open(listOf());
    fireEvent.click(await screen.findByRole('button', { name: 'Add a membership type' }));
    type_('Name', 'Gold 12 months');
    type_('Price (£)', '49.99');
    expect(screen.queryByLabelText('Early cancellation fee (£)')).toBeNull();
    pickLine('Minimum term', 'A minimum term');
    expect(
      screen.getByText('Added once to the bills of a member you cancel early, inside the minimum term. Members you release for a reason, such as moving away, pay none. Leave it empty for none.'),
    ).toBeTruthy();
    type_('Early cancellation fee (£)', '0');
    fireEvent.click(screen.getByRole('button', { name: 'Add membership type' }));
    expect(await screen.findByText('Type the early cancellation fee as a number, like 25.00, or leave it empty.')).toBeTruthy();
    expect(orgService.createMembershipType).not.toHaveBeenCalled();
    type_('Early cancellation fee (£)', '99');
    fireEvent.click(screen.getByRole('button', { name: 'Add membership type' }));
    await waitFor(() => expect(orgService.createMembershipType).toHaveBeenCalledTimes(1));
    expect(orgService.createMembershipType.mock.calls[0][1]).toMatchObject({ contractPeriods: 12, contractThen: 'renews', leaveFeeMinor: 9900 });
    expect(await screen.findByText('Early cancellation fee: £99.00')).toBeTruthy();
  });

  it('sends the typed price as whole minor units, once, and the list that comes back is drawn', async () => {
    const saved = type({ name: 'Gold Monthly', priceMinor: 4999 });
    orgService.createMembershipType.mockResolvedValue({ data: listOf({ types: [saved] }) });
    open(listOf());
    fireEvent.click(await screen.findByRole('button', { name: 'Add a membership type' }));
    type_('Name', '  Gold Monthly ');
    type_('Price (£)', '49.99');
    fireEvent.click(screen.getByRole('button', { name: 'Add membership type' }));
    await waitFor(() => expect(orgService.createMembershipType).toHaveBeenCalledTimes(1));
    expect(orgService.createMembershipType).toHaveBeenCalledWith(ORG.id, {
      name: 'Gold Monthly',
      description: null,
      kind: 'recurring',
      priceMinor: 4999,
      termCount: 1,
      termUnit: 'month',
      packClasses: null,
      packDays: null,
      access: 'all_classes',
      bookingsLimit: null,
      bookingsPeriod: null,
      classTypeIds: null,
      includesPt: false,
      ptLimit: null,
      ptPeriod: null,
      taxRateIds: [],
      joiningFeeMinor: 0,
      contractPeriods: null,
      contractThen: null,
      leaveFeeMinor: null,
      noticeDays: null,
      coolingOffDays: null,
      renewalReminderDays: null, termReminderDays: null,
      soldInApp: false,
    });
    expect(await screen.findByText('£49.99 every month')).toBeTruthy();
    // The form closes on a save.
    expect(screen.queryByLabelText('Name')).toBeNull();
  });

  it('a price that is not plainly a number is never sent, and the form says how to type one', async () => {
    open(listOf());
    fireEvent.click(await screen.findByRole('button', { name: 'Add a membership type' }));
    type_('Name', 'Gold');
    for (const typed of ['49,99', '£49.99', '']) {
      type_('Price (£)', typed);
      fireEvent.click(screen.getByRole('button', { name: 'Add membership type' }));
      expect(screen.getByText('Type the price as a number, like 49.99. Type 0 for free.')).toBeTruthy();
      // Beside the button too, and the wrong box takes the keyboard: the sentence under
      // it may be off the screen on a long form.
      expect(screen.getByRole('alert').textContent).toBe('Not saved yet. Fix what is marked in red above.');
      expect(document.activeElement).toBe(screen.getByLabelText('Price (£)'));
    }
    // Typing does not pull the keyboard back, and a right price clears both sentences.
    screen.getByLabelText('Name').focus();
    type_('Name', 'Gold Monthly');
    expect(document.activeElement).toBe(screen.getByLabelText('Name'));
    type_('Price (£)', '49.99');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(/Type the price as a number/)).toBeNull();
    expect(orgService.createMembershipType).not.toHaveBeenCalled();
  });

  it('shows the boxes its kind needs: a pack its classes and days, a day pass neither', async () => {
    orgService.createMembershipType.mockResolvedValue({ data: listOf() });
    open(listOf({ classChoices: [SPIN, YOGA] }));
    fireEvent.click(await screen.findByRole('button', { name: 'Add a membership type' }));
    expect(screen.getByLabelText('Charged every')).toBeTruthy();
    expect(screen.getByLabelText('Classes')).toBeTruthy();
    expect(within(screen.getByRole('radiogroup', { name: 'How is it paid?' })).getAllByRole('radio')).toHaveLength(5);

    fireEvent.click(screen.getByRole('radio', { name: /^Class pack/ }));
    expect(screen.getByLabelText('Classes in the pack')).toBeTruthy();
    expect(screen.getByLabelText('Days to use them in')).toBeTruthy();
    expect(screen.queryByLabelText('Charged every')).toBeNull();
    expect(screen.queryByLabelText('Classes')).toBeNull();

    fireEvent.click(screen.getByRole('radio', { name: /^Day pass/ }));
    expect(screen.queryByLabelText('Classes in the pack')).toBeNull();
    type_('Name', 'Day pass');
    type_('Price (£)', '15');
    pickLine('Which classes', 'Only the classes I tick');
    fireEvent.click(screen.getByRole('button', { name: 'Add membership type' }));
    expect(screen.getByText('Tick at least one class, or choose Every class.')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Yoga'));
    fireEvent.click(screen.getByRole('button', { name: 'Add membership type' }));
    await waitFor(() => expect(orgService.createMembershipType).toHaveBeenCalledTimes(1));
    expect(orgService.createMembershipType.mock.calls[0][1]).toMatchObject({
      name: 'Day pass',
      kind: 'pack',
      priceMinor: 1500,
      packClasses: 1,
      packDays: 1,
      termCount: null,
      classTypeIds: [YOGA.id],
    });
  });

  it("says the server's own reason when it refuses, and keeps what was typed", async () => {
    orgService.createMembershipType.mockRejectedValue({
      response: { status: 409, data: { error: 'membership_type_name_taken', message: 'You already have a membership type with this name. Pick another name.' } },
    });
    open(listOf());
    fireEvent.click(await screen.findByRole('button', { name: 'Add a membership type' }));
    type_('Name', 'Gold');
    type_('Price (£)', '49.99');
    fireEvent.click(screen.getByRole('button', { name: 'Add membership type' }));
    expect((await screen.findByRole('alert')).textContent).toBe('You already have a membership type with this name. Pick another name.');
    expect(screen.getByLabelText('Name').value).toBe('Gold');
    expect(screen.getByLabelText('Price (£)').value).toBe('49.99');
  });

  it('a gym with no country is told to set it, and is offered no form', async () => {
    open(listOf({ currency: null }));
    // Somebody who may not change the gym's details is told who can, and given no button.
    expect(await screen.findByText(/A membership type can't be added until your country is set\. Ask the owner to set it in Gym details\./)).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Open Settings' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add a membership type' })).toBeNull();
  });

  it('a full list says so instead of offering Add', async () => {
    open(listOf({ types: Array.from({ length: 60 }, (_, i) => type({ name: `Type ${String(i)}` })) }));
    expect(await screen.findByText('You can have 60 membership types. Archive one you no longer sell first.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add a membership type' })).toBeNull();
  });
});

describe('the gym\x27s own options', () => {
  it('sends its description and a class limit counted by the week or the month', async () => {
    orgService.createMembershipType.mockResolvedValue({ data: listOf() });
    open(listOf());
    fireEvent.click(await screen.findByRole('button', { name: 'Add a membership type' }));
    type_('Name', 'Twice a week');
    type_('Description (optional)', ' Two classes a week, any time ');
    type_('Price (£)', '35');
    pickLine('Classes', 'A limit on classes');
    type_('How many classes', '2');
    pickLine('How many classes: a week or a month', 'a week');
    fireEvent.click(screen.getByRole('button', { name: 'Add membership type' }));
    await waitFor(() => expect(orgService.createMembershipType).toHaveBeenCalledTimes(1));
    expect(orgService.createMembershipType.mock.calls[0][1]).toMatchObject({
      name: 'Twice a week',
      description: 'Two classes a week, any time',
      kind: 'recurring',
      priceMinor: 3500,
      access: 'limited',
      bookingsLimit: 2,
      bookingsPeriod: 'week',
    });
  });

  it('an empty list says how a gym starts, in its own words', async () => {
    open(listOf());
    expect(await screen.findByText(/Add each thing you sell, with your own name and price/)).toBeTruthy();
  });
});

describe('a limit on personal training sessions', () => {
  it('is offered once the type includes personal training, and is sent as typed', async () => {
    open(listOf());
    fireEvent.click(await screen.findByRole('button', { name: 'Add a membership type' }));
    type_('Name', 'Gold');
    type_('Price (£)', '99');
    // Nothing about a limit until the type includes personal training.
    expect(screen.queryByLabelText('Personal training sessions')).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: /Includes personal training/ }));
    expect(pickedLine('Personal training sessions')).toBe('No limit');
    expect(screen.queryByLabelText('How many sessions')).toBeNull();
    pickLine('Personal training sessions', 'A limit on sessions');
    expect(screen.getByLabelText('How many sessions').value).toBe('4');
    expect(screen.getByText(/A week is Monday to Sunday; a month is the calendar month\./)).toBeTruthy();

    // Not a number: nothing is sent, and the box says how.
    type_('How many sessions', 'four');
    fireEvent.click(screen.getByRole('button', { name: 'Add membership type' }));
    expect(await screen.findByText('Type how many sessions, from 1 to 200.')).toBeTruthy();
    expect(orgService.createMembershipType).not.toHaveBeenCalled();

    type_('How many sessions', '2');
    pickLine('How many sessions: a week or a month', 'a week');
    orgService.createMembershipType.mockResolvedValue({ data: listOf({ types: [type({ name: 'Gold', includesPt: true, ptLimit: 2, ptPeriod: 'week' })] }) });
    fireEvent.click(screen.getByRole('button', { name: 'Add membership type' }));
    await waitFor(() => expect(orgService.createMembershipType).toHaveBeenCalledTimes(1));
    expect(orgService.createMembershipType.mock.calls[0][1]).toMatchObject({ includesPt: true, ptLimit: 2, ptPeriod: 'week' });
    // The list that comes back says the limit on the type's own line.
    expect(await screen.findByText(/2 personal training sessions a week/)).toBeTruthy();
  });

  it("a Pilates studio's form names its instructors (5f-ii)", async () => {
    open(listOf(), { org: { ...ORG, orgType: 'pilates_studio' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Add a membership type' }));
    expect(screen.getByText('Sessions with an instructor can be booked on this membership.')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: /^Class pack/ }));
    expect(screen.getByText('Each session booked with an instructor uses one from the pack.')).toBeTruthy();
  });

  it("a Pilates studio's list and form say open studio, never gym (5f-iii)", async () => {
    open(
      listOf({
        types: [
          type({ name: 'Open practice', access: 'gym_only' }),
          type({ name: 'Day pass', kind: 'pack', termCount: null, termUnit: null, packClasses: 1, packDays: 1, priceMinor: 1500 }),
        ],
      }),
      { org: { ...ORG, orgType: 'pilates_studio' } },
    );
    const rows = await screen.findAllByRole('listitem');
    expect(within(rows[0]).getByText('No classes, open studio only')).toBeTruthy();
    expect(within(rows[1]).getByText('Open studio or any class')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add a membership type' }));
    expect(screen.getByLabelText('Description (optional)').getAttribute('placeholder')).toBe('For example: All classes and open studio');
    expect(linesOf('Classes')).toContain('No classes, open studio only');
    expect(screen.getByText('Charged every week, month or year until it is cancelled.')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/\bgym\b/i);
  });

  it('a pack is offered no limit: each session uses one from the pack', async () => {
    open(listOf());
    fireEvent.click(await screen.findByRole('button', { name: 'Add a membership type' }));
    fireEvent.click(screen.getByRole('radio', { name: /^Class pack/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Includes personal training/ }));
    expect(screen.queryByLabelText('Personal training sessions')).toBeNull();
  });
});

describe('a renewal reminder (18v-iv)', () => {
  it('names who would be emailed, and when, before it is saved; sends it with the line and shows it on its row', async () => {
    const gold = type({ name: 'Gold Yearly', termUnit: 'year', priceMinor: 49900 });
    orgService.previewRenewalReminder.mockResolvedValue({
      data: {
        people: [
          { entryId: '44444444-4444-4444-8444-000000000001', name: 'Ana Ruiz', paidBy: null, status: { state: 'will_send', on: '2026-11-07', aboutOn: '2026-12-07' } },
          { entryId: '44444444-4444-4444-8444-000000000002', name: 'Nell Phone', paidBy: null, status: { state: 'no_email', on: null, aboutOn: '2026-12-07' } },
        ],
      },
    });
    orgService.updateMembershipType.mockResolvedValue({ data: listOf({ types: [{ ...gold, renewalReminderDays: 30 }] }) });
    open(listOf({ types: [gold] }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Gold Yearly' }));
    // No minimum term: only before every renewal is offered.
    expect(screen.queryByLabelText('Reminder before the minimum term ends')).toBeNull();
    pickLine('Reminder before every renewal', '30 days before');
    const box = await screen.findByTestId('reminder-box-every_renewal');
    expect(within(box).getByText('Will be emailed (1)')).toBeTruthy();
    expect(within(box).getByText('Ana Ruiz · to be emailed 7 Nov · renews 7 Dec')).toBeTruthy();
    expect(within(box).getByText('Not emailed: whoever pays has no email address (1)')).toBeTruthy();
    expect(orgService.previewRenewalReminder).toHaveBeenLastCalledWith(ORG.id, gold.id, { when: 'every_renewal', days: 30 });
    expect(orgService.updateMembershipType).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(orgService.updateMembershipType).toHaveBeenCalledTimes(1));
    expect(orgService.updateMembershipType.mock.calls[0][2]).toMatchObject({ renewalReminderDays: 30, termReminderDays: null });
    expect(await screen.findByText('Renewal reminder: 30 days before every renewal')).toBeTruthy();
  });

  it('with a minimum term, both: each its own pick and its own box, sent together', async () => {
    const gold = type({ name: 'Gold Term', contractPeriods: 12, contractThen: 'renews' });
    orgService.previewRenewalReminder.mockImplementation((_g, _t, setting) =>
      Promise.resolve({
        data: { people: [{ entryId: '44444444-4444-4444-8444-000000000001', name: 'Ana Ruiz', paidBy: null, status: { state: 'will_send', on: setting.when === 'term_end' ? '2027-10-04' : '2026-11-27', aboutOn: setting.when === 'term_end' ? '2027-11-02' : '2026-12-03' } }] },
      }),
    );
    orgService.updateMembershipType.mockResolvedValue({ data: listOf({ types: [{ ...gold, renewalReminderDays: 7, termReminderDays: 30 }] }) });
    open(listOf({ types: [gold] }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Gold Term' }));
    pickLine('Reminder before every renewal', '7 days before');
    pickLine('Reminder before the minimum term ends', '30 days before');
    expect(within(await screen.findByTestId('reminder-box-every_renewal')).getByText('Ana Ruiz · to be emailed 27 Nov · renews 3 Dec')).toBeTruthy();
    expect(within(await screen.findByTestId('reminder-box-term_end')).getByText('Ana Ruiz · to be emailed 4 Oct · term ends 2 Nov')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(orgService.updateMembershipType).toHaveBeenCalledTimes(1));
    expect(orgService.updateMembershipType.mock.calls[0][2]).toMatchObject({ renewalReminderDays: 7, termReminderDays: 30 });
    expect(await screen.findByText('Minimum term reminder: 30 days before it ends')).toBeTruthy();
  });
});

describe('a higher price for members already on it (18w)', () => {
  const ANA = '66666666-6666-4666-8666-000000000001';
  const BEN = '66666666-6666-4666-8666-000000000002';
  const NELL = '66666666-6666-4666-8666-000000000003';
  const status = (state, over = {}) => ({ state, fromMinor: 4999, toMinor: 5499, startsOn: '2026-12-03', on: '2026-11-03', ...over });
  const person = (membershipId, name, s) => ({ membershipId, entryId: membershipId.replace('6666-4666', '7777-4777'), name, paidBy: null, status: s });
  const offer = {
    currency: 'GBP',
    people: [
      person(ANA, 'Ana Ruiz', status('will_send')),
      person(BEN, 'Ben Okafor', status('will_send')),
      person(NELL, 'Nell Phone', status('no_email', { toMinor: 4999, startsOn: null, on: null })),
    ],
  };
  afterEach(() => orgService.previewPriceRaise.mockImplementation(() => Promise.resolve({ data: { currency: 'GBP', people: [] } })));

  it('asks what the members already on it pay, names who goes up and who won\'t, and sends only those ticked', async () => {
    const gold = type({ name: 'Gold Monthly', priceMinor: 4999 });
    orgService.previewPriceRaise.mockResolvedValue({ data: offer });
    orgService.updateMembershipType.mockResolvedValue({ data: { ...listOf({ types: [{ ...gold, priceMinor: 5499 }] }), raised: 1 } });
    open(listOf({ types: [gold] }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Gold Monthly' }));
    // A lower price asks nothing.
    type_('Price (£)', '45.00');
    expect(screen.queryByTestId('raise-field')).toBeNull();
    type_('Price (£)', '54.99');
    const field = await screen.findByTestId('raise-field');
    expect(orgService.previewPriceRaise).toHaveBeenLastCalledWith(ORG.id, gold.id, { priceMinor: 5499, noticeDays: 30 });
    expect(within(field).getByText('They go on paying £49.99. Only members who join from now on pay the new price.')).toBeTruthy();

    // Nothing chosen: Save is refused with the reason under the question, and nothing is sent.
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await within(field).findByText('Choose what the members already on it pay.')).toBeTruthy();
    expect(orgService.updateMembershipType).not.toHaveBeenCalled();

    fireEvent.click(within(field).getByRole('radio', { name: /^Move them to the new price/ }));
    const box = await screen.findByTestId('raise-box');
    expect(within(box).getByText('Pays the new price (2)')).toBeTruthy();
    expect(within(box).getByText("Won't change: no email address to send the notice to (1)")).toBeTruthy();
    expect(within(box).getByText('Nell Phone')).toBeTruthy();
    const ben = within(box).getByRole('checkbox', { name: 'Ben Okafor · £49.99 to £54.99 from 3 Dec · emailed 3 Nov' });
    expect(ben.checked).toBe(true);
    fireEvent.click(ben);
    expect(ben.checked).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(orgService.updateMembershipType).toHaveBeenCalledTimes(1));
    expect(orgService.updateMembershipType.mock.calls[0][2]).toMatchObject({ priceMinor: 5499, raise: { noticeDays: 30, membershipIds: [ANA] } });
    // Said in the line's own row.
    expect(await screen.findByText('Saved. 1 member pays the new price from their first payment at least 30 days away, and each is emailed 30 days before it.')).toBeTruthy();
  });

  it('a shorter notice asks again; Keep their price sends no raise; nobody on it asks nothing', async () => {
    const gold = type({ name: 'Gold Monthly', priceMinor: 4999 });
    orgService.previewPriceRaise.mockResolvedValue({ data: offer });
    orgService.updateMembershipType.mockResolvedValue({ data: listOf({ types: [{ ...gold, priceMinor: 5499 }] }) });
    open(listOf({ types: [gold] }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Gold Monthly' }));
    type_('Price (£)', '54.99');
    const field = await screen.findByTestId('raise-field');
    fireEvent.click(within(field).getByRole('radio', { name: /^Move them to the new price/ }));
    pickLine('Email them', '7 days before');
    await waitFor(() => expect(orgService.previewPriceRaise).toHaveBeenLastCalledWith(ORG.id, gold.id, { priceMinor: 5499, noticeDays: 7 }));
    fireEvent.click(within(field).getByRole('radio', { name: /^Keep their price/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(orgService.updateMembershipType).toHaveBeenCalledTimes(1));
    expect(orgService.updateMembershipType.mock.calls[0][2].raise).toBeUndefined();
    cleanup();

    orgService.previewPriceRaise.mockResolvedValue({ data: { currency: 'GBP', people: [] } });
    open(listOf({ types: [gold] }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Gold Monthly' }));
    type_('Price (£)', '54.99');
    await waitFor(() => expect(orgService.previewPriceRaise).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByTestId('raise-field')).toBeNull();
  });
});

describe('a membership type on a page of its own (V4b-ii)', () => {
  const ANA = '66666666-6666-4666-8666-000000000011';
  const BEN = '66666666-6666-4666-8666-000000000012';
  const status = (state) => ({ state, fromMinor: 2999, toMinor: 3499, startsOn: '2026-12-03', on: '2026-11-03' });
  const person = (membershipId, name) => ({ membershipId, entryId: membershipId.replace('6666-4666', '7777-4777'), name, paidBy: null, status: status('will_send') });
  afterEach(() => orgService.previewPriceRaise.mockImplementation(() => Promise.resolve({ data: { currency: 'GBP', people: [] } })));

  // The worst thing: members of the type being changed charged the new price when staff unticked them or chose
  // Keep their price, or the raise sent for the other type.
  it('Edit on the second of two types opens its own page, and Save raises only the ticked members of that type', async () => {
    const gold = type({ name: 'Gold Monthly', priceMinor: 4999 });
    const silver = type({ name: 'Silver Monthly', priceMinor: 2999 });
    const GIL = '66666666-6666-4666-8666-000000000019';
    // Each type's own people: a box that asked about Gold while Silver is open would show Gil and send his id.
    orgService.previewPriceRaise.mockImplementation((_gym, typeId) =>
      Promise.resolve({ data: { currency: 'GBP', people: typeId === silver.id ? [person(ANA, 'Ana Ruiz'), person(BEN, 'Ben Okafor')] : [person(GIL, 'Gil Gold')] } }),
    );
    orgService.updateMembershipType.mockResolvedValue({ data: { ...listOf({ types: [gold, { ...silver, priceMinor: 3499 }] }), raised: 1 } });
    open(listOf({ types: [gold, silver] }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Silver Monthly' }));

    // A page of its own: its title, the way back, and nothing of the price list under it.
    expect(screen.getByRole('heading', { level: 1, name: 'Edit membership type' })).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'You are here' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Price list' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit Gold Monthly' })).toBeNull();
    expect(screen.getByLabelText('Name').value).toBe('Silver Monthly');

    type_('Price (£)', '34.99');
    const field = await screen.findByTestId('raise-field');
    fireEvent.click(within(field).getByRole('radio', { name: /^Move them to the new price/ }));
    const box = await screen.findByTestId('raise-box');
    expect(orgService.previewPriceRaise.mock.calls.every(([, typeId]) => typeId === silver.id)).toBe(true);
    expect(within(box).queryByText(/Gil Gold/)).toBeNull();
    fireEvent.click(within(box).getByRole('checkbox', { name: /^Ben Okafor/ }));
    // Save and Cancel are in the one bar held at the foot of the screen.
    const bar = screen.getByTestId('type-form-save');
    expect(within(bar).getByRole('button', { name: 'Cancel' })).toBeTruthy();
    fireEvent.click(within(bar).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(orgService.updateMembershipType).toHaveBeenCalledTimes(1));
    expect(orgService.updateMembershipType.mock.calls[0][1]).toBe(silver.id);
    expect(orgService.updateMembershipType.mock.calls[0][2]).toMatchObject({ priceMinor: 3499, raise: { noticeDays: 30, membershipIds: [ANA] } });
    // Back on the price list, said in Silver's own row.
    const rows = await screen.findAllByRole('listitem');
    expect(within(rows.find((r) => within(r).queryByText('Silver Monthly', { selector: 'span.c-w6' }))).getByText(/^Saved. 1 member pays the new price/)).toBeTruthy();
  });
});

describe('changing, archiving and putting back', () => {
  it('opens a type as it was saved, its kind fixed, and saves in the money it was made in', async () => {
    // Yen in a pound gym: 4999 yen is typed "4999" and 55 yen is 55, where a form that
    // took the gym's pounds would show 49.99 and send 5500.
    const gold = type({ name: 'Gold Monthly', currency: 'JPY', priceMinor: 4999, termCount: 3 });
    orgService.updateMembershipType.mockResolvedValue({ data: listOf({ types: [{ ...gold, priceMinor: 55 }] }) });
    open(listOf({ types: [gold] }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Gold Monthly' }));
    expect(screen.getByLabelText('Name').value).toBe('Gold Monthly');
    expect(screen.getByLabelText('Price (¥)').value).toBe('4999');
    expect(screen.getByLabelText('Charged every').value).toBe('3');
    for (const radio of within(screen.getByRole('radiogroup', { name: 'How is it paid?' })).getAllByRole('radio')) expect(radio.disabled).toBe(true);
    expect(screen.getByRole('radio', { name: /^Recurring/ }).checked).toBe(true);
    expect(screen.getByText(/How it is paid can't be changed once it is saved/)).toBeTruthy();

    type_('Price (¥)', '55');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(orgService.updateMembershipType).toHaveBeenCalledTimes(1));
    expect(orgService.updateMembershipType.mock.calls[0][1]).toBe(gold.id);
    expect(orgService.updateMembershipType.mock.calls[0][2]).toMatchObject({
      kind: 'recurring',
      priceMinor: 55,
      termCount: 3,
      updatedAt: '2026-10-04T09:00:00.000Z',
    });
    expect(await screen.findByText('¥55 every 3 months')).toBeTruthy();
  });

  it('a type somebody else changed meanwhile is not saved over: the list is read again and the reason said', async () => {
    const gold = type();
    orgService.updateMembershipType.mockRejectedValue({
      response: { status: 409, data: { error: 'membership_type_changed', message: 'Somebody changed this membership type while you had it open. Nothing was saved: check it and try again.' } },
    });
    open(listOf({ types: [gold] }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Gold Monthly' }));
    orgService.getMembershipTypes.mockResolvedValue({ data: listOf({ types: [{ ...gold, priceMinor: 6000, updatedAt: '2026-10-04T09:30:00.000Z' }] }) });
    type_('Name', 'Gold Plus');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Somebody changed this membership type/);
    expect(await screen.findByText('£60.00 every month')).toBeTruthy();
    expect(screen.queryByLabelText('Name')).toBeNull();
  });

  it("while a type's page is open, no row can be changed or archived, so nothing typed is thrown away", async () => {
    open(listOf({ types: [type(), type({ name: 'Silver' })] }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Gold Monthly' }));
    type_('Price (£)', '60');
    for (const name of ['Edit Silver', 'Archive Silver', 'Edit Gold Monthly', 'Archive Gold Monthly']) {
      expect(screen.queryByRole('button', { name }), name).toBeNull();
    }
    expect(screen.getByLabelText('Price (£)').value).toBe('60');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Edit Silver' }).disabled).toBe(false);
  });

  it('Cancel changes nothing', async () => {
    const gold = type();
    open(listOf({ types: [gold] }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Gold Monthly' }));
    type_('Price (£)', '1');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByLabelText('Name')).toBeNull();
    expect(orgService.updateMembershipType).not.toHaveBeenCalled();
    expect(screen.getByText('£49.99 every month')).toBeTruthy();
  });

  it('archives only after asking, and says nothing is deleted', async () => {
    const gold = type();
    orgService.archiveMembershipType.mockResolvedValue({ data: listOf({ archived: [{ ...gold, archivedAt: '2026-10-04T10:00:00.000Z' }], archivedTotal: 1 }) });
    open(listOf({ types: [gold] }));
    fireEvent.click(await screen.findByRole('button', { name: 'Archive Gold Monthly' }));
    expect(screen.getByText('Archive Gold Monthly? It leaves your price list. Nothing is deleted, and you can put it back.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(orgService.archiveMembershipType).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Archive Gold Monthly' }));
    fireEvent.click(screen.getByRole('button', { name: 'Archive' }));
    await waitFor(() => expect(orgService.archiveMembershipType).toHaveBeenCalledWith(ORG.id, gold.id));
    expect(await screen.findByRole('button', { name: 'Show archived (1)' })).toBeTruthy();
  });

  it('puts an archived type back from the archived list', async () => {
    const gold = type({ archivedAt: '2026-10-04T10:00:00.000Z' });
    orgService.restoreMembershipType.mockResolvedValue({ data: listOf({ types: [{ ...gold, archivedAt: null }] }) });
    open(listOf({ archived: [gold], archivedTotal: 3 }));
    fireEvent.click(await screen.findByRole('button', { name: 'Show archived (3)' }));
    expect(screen.getByText('Showing the newest 1 of 3.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Put back Gold Monthly' }));
    await waitFor(() => expect(orgService.restoreMembershipType).toHaveBeenCalledWith(ORG.id, gold.id));
    expect(await screen.findByRole('button', { name: 'Edit Gold Monthly' })).toBeTruthy();
  });
});

// V4b-ii: a type being added or changed is a page of its own, in five numbered parts (board `MembershipAdd`).
describe('where the form opens', () => {
  it('a new type: a page of its own in its parts, the way back at the top, and the Add button back after', async () => {
    open(listOf({ types: [type()] }));
    fireEvent.click(await screen.findByRole('button', { name: 'Add a membership type' }));
    const form = screen.getByRole('form', { name: 'Add a membership type' });
    expect(screen.getByRole('heading', { level: 1, name: 'Add a membership type' })).toBeTruthy();
    expect(screen.getByText('Give it a name and a price, then say how it is paid and what it includes.')).toBeTruthy();
    expect(within(form).getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Name and description', 'How is it paid?', 'Price and payment', 'What it includes', 'In the app', "You're adding",
    ]);
    // While there is still a choice to make, the form says it is made once.
    expect(
      within(form).getByText("How it is paid can't be changed once it is saved. To sell it another way later, archive this one and add a new one."),
    ).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Price list' })).toBeNull();
    expect(screen.queryByRole('tablist', { name: 'Memberships' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add a membership type' })).toBeNull();
    // The trail at the top goes back as Cancel does.
    fireEvent.click(within(screen.getByRole('navigation', { name: 'You are here' })).getByRole('button', { name: 'Price list' }));
    expect(screen.queryByRole('form')).toBeNull();
    expect(screen.getByRole('region', { name: 'Price list' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add a membership type' }).disabled).toBe(false);
  });

  it("a type being changed: its own page, never another type's, and back at its row after", async () => {
    const had = Element.prototype.scrollIntoView;
    const into = vi.fn();
    Element.prototype.scrollIntoView = into;
    try {
      open(listOf({ types: [type(), type({ name: 'Silver' })] }));
      fireEvent.click(await screen.findByRole('button', { name: 'Edit Silver' }));
      const form = screen.getByRole('form', { name: 'Edit membership type' });
      expect(within(form).getByLabelText('Name').value).toBe('Silver');
      expect(within(form).getByRole('heading', { level: 2, name: "You're changing" })).toBeTruthy();
      // The page opens at its title, in front of the keys.
      expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Edit membership type' }));
      fireEvent.click(within(form).getByRole('button', { name: 'Cancel' }));
      const edit = screen.getByRole('button', { name: 'Edit Silver' });
      await waitFor(() => expect(into.mock.instances).toContain(edit.closest('li')));
      // The keys are back on the button that opened it.
      expect(document.activeElement).toBe(edit);

      // Add's Cancel: back at the Add button, the keys on it.
      fireEvent.click(screen.getByRole('button', { name: 'Add a membership type' }));
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      const add = screen.getByRole('button', { name: 'Add a membership type' });
      await waitFor(() => expect(document.activeElement).toBe(add));
      expect(into.mock.instances).toContain(add);
    } finally {
      Element.prototype.scrollIntoView = had;
    }
  });

  it('the summary fills in as they type, and says what is not set yet', async () => {
    open(listOf({ types: [], taxRates: [{ id: '44444444-4444-4444-8444-000000000001', name: 'VAT', pcm: 20000 }], taxIncluded: false }));
    fireEvent.click(await screen.findByRole('button', { name: 'Add a membership type' }));
    const sum = screen.getByRole('complementary', { name: "You're adding" });
    const line = (label) => within(sum).getByText(label, { selector: 'dt' }).nextElementSibling.textContent;
    expect(line('Name')).toBe('Not set yet');
    expect(line('Price')).toBe('Not set yet');
    expect(line('How it is paid')).toBe('Recurring');
    type_('Name', 'Gold 12');
    fireEvent.click(screen.getByRole('radio', { name: /^Recurring/ }));
    type_('Price (£)', '45');
    fireEvent.click(screen.getByRole('checkbox', { name: 'VAT 20%' }));
    expect(within(sum).getByText('Gold 12')).toBeTruthy();
    expect(within(sum).getByText('Recurring')).toBeTruthy();
    expect(within(sum).getByText('£45.00 every month')).toBeTruthy();
    expect(within(sum).getByText('Plus VAT 20% on each payment')).toBeTruthy();
    expect(within(sum).getByText('Unlimited classes')).toBeTruthy();
    // The same in one line in the save bar, for a screen where the summary is under the parts.
    expect(within(screen.getByTestId('type-form-save')).getByText("You're adding: Gold 12 · Recurring · £45.00 every month")).toBeTruthy();
    // A price that is not a price is never summed up as one.
    type_('Price (£)', 'abc');
    expect(line('Price')).toBe('Not set yet');
    expect(line('Name')).toBe('Gold 12');
    expect(within(sum).queryByText(/every month/)).toBeNull();
  });

  it("what Add and Save did is said in the type's own row, back on the price list", async () => {
    const gold = type();
    const made = type({ name: 'Click Gold', priceMinor: 4500 });
    orgService.createMembershipType.mockResolvedValue({ data: listOf({ types: [gold, made] }) });
    open(listOf({ types: [gold] }));
    fireEvent.click(await screen.findByRole('button', { name: 'Add a membership type' }));
    type_('Name', 'Click Gold');
    type_('Price (£)', '45');
    fireEvent.click(screen.getByRole('button', { name: 'Add membership type' }));
    const rowOf = (name) => screen.getByRole('button', { name: `Edit ${name}` }).closest('li');
    await waitFor(() => expect(within(rowOf('Click Gold')).getByText('Added to your price list.')).toBeTruthy());
    expect(within(rowOf('Gold Monthly')).queryByText('Added to your price list.')).toBeNull();

    orgService.updateMembershipType.mockResolvedValue({ data: listOf({ types: [{ ...gold, priceMinor: 3999 }, made] }) });
    fireEvent.click(screen.getByRole('button', { name: 'Edit Gold Monthly' }));
    type_('Price (£)', '39.99');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(within(rowOf('Gold Monthly')).getByText('Saved.')).toBeTruthy());
    expect(within(rowOf('Click Gold')).queryByText('Added to your price list.')).toBeNull();
  });

  it('a change not saved yet is said beside Save', async () => {
    open(listOf({ types: [type()] }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Gold Monthly' }));
    const bar = screen.getByTestId('type-form-save');
    expect(within(bar).queryByText("You have changes that aren't saved.")).toBeNull();
    type_('Price (£)', '60');
    expect(within(bar).getByText("You have changes that aren't saved.")).toBeTruthy();
    type_('Price (£)', '49.99');
    expect(within(bar).queryByText("You have changes that aren't saved.")).toBeNull();
  });

  it("the list of who is on it, read for a higher price, is not a change of the staff's own", async () => {
    orgService.previewPriceRaise.mockResolvedValue({ data: { currency: 'GBP', people: [] } });
    open(listOf({ types: [type()] }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Gold Monthly' }));
    const bar = screen.getByTestId('type-form-save');
    type_('Price (£)', '59.99');
    await waitFor(() => expect(orgService.previewPriceRaise).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 50));
    type_('Price (£)', '49.99');
    expect(within(bar).queryByText("You have changes that aren't saved.")).toBeNull();
    orgService.previewPriceRaise.mockImplementation(() => Promise.resolve({ data: { currency: 'GBP', people: [] } }));
  });

  it("a save refused because somebody else changed the type is said in that type's row, back on the price list", async () => {
    orgService.updateMembershipType.mockRejectedValue({
      response: { status: 409, data: { error: 'membership_type_changed', message: 'Somebody else changed this membership type. Open it again to see it as it is now.' } },
    });
    open(listOf({ types: [type(), type({ name: 'Silver' })] }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Silver' }));
    type_('Price (£)', '30');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    const said = await screen.findByText('Somebody else changed this membership type. Open it again to see it as it is now.');
    expect(screen.queryByRole('form')).toBeNull();
    expect(screen.getByRole('button', { name: 'Edit Silver' }).closest('li').contains(said)).toBe(true);
    expect(screen.getAllByText('Somebody else changed this membership type. Open it again to see it as it is now.')).toHaveLength(1);
  });

  it('a refused save is said inside the form, beside its button, and goes with the form on Cancel', async () => {
    orgService.updateMembershipType.mockRejectedValue({
      response: { status: 409, data: { error: 'membership_type_name_taken', message: 'You already have a membership type with this name. Pick another name.' } },
    });
    open(listOf({ types: [type(), type({ name: 'Silver' })] }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Silver' }));
    type_('Name', 'Gold Monthly');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    const said = await screen.findByRole('alert');
    expect(said.textContent).toBe('You already have a membership type with this name. Pick another name.');
    expect(screen.getByRole('form', { name: 'Edit membership type' }).contains(said)).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('form')).toBeNull();
  });

  it('an archive the server refuses is said on the page and brought into view', async () => {
    const had = Element.prototype.scrollIntoView;
    const into = vi.fn();
    Element.prototype.scrollIntoView = into;
    try {
      orgService.archiveMembershipType.mockRejectedValue({ response: { status: 500, data: {} } });
      open(listOf({ types: [type()] }));
      fireEvent.click(await screen.findByRole('button', { name: 'Archive Gold Monthly' }));
      fireEvent.click(screen.getByRole('button', { name: 'Archive' }));
      const said = await screen.findByRole('alert');
      expect(said.textContent).toBe("We couldn't archive that. Please try again.");
      await waitFor(() => expect(into.mock.instances.some((el) => el.contains(said))).toBe(true));
      expect(screen.getByText('Gold Monthly')).toBeTruthy();
    } finally {
      Element.prototype.scrollIntoView = had;
    }
  });
});

// While a type's page is open, nothing on the price list can be pressed: it is not on the screen.
describe("while a type's page is open, nothing can take its row away", () => {
  const OLD = { ...type({ name: 'Old' }), archivedAt: '2026-10-01T09:00:00.000Z' };

  it('Put back is not on the page, and is back once the page is cancelled', async () => {
    open(listOf({ types: [type()], archived: [OLD], archivedTotal: 1 }));
    fireEvent.click(await screen.findByRole('button', { name: 'Show archived (1)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit Gold Monthly' }));
    expect(screen.queryByRole('button', { name: 'Put back Old' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Put back Old' }).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Add a membership type' }));
    expect(screen.queryByRole('button', { name: 'Put back Old' })).toBeNull();
    expect(orgService.restoreMembershipType).not.toHaveBeenCalled();
  });
});

// SELL IN THE APP (18k-i; Kd, 2026-11-06): a tick on a paid-once membership or a pack with a price, never a trial, and
// not yet a repeating membership (18k-iv, after 18l); while Square can't take a payment, the place to set it up for
// whoever may, and a sentence for whoever may not.
describe('sell in the app (18k-i)', () => {
  const SQUARE = { state: 'connected', businessName: 'Iron House', locationName: 'Main', locations: [], connectedAt: '2026-10-20T09:00:00.000Z', removedAt: null };
  const box = (over = {}) => ({ availability: 'square', country: 'GB', canConnect: true, squareReady: true, square: SQUARE, terminals: null, needsAllow: false, allowFor: [], ...over });
  const OWNER = { ...ORG, slug: 'iron-house', staffRole: 'owner' };
  const MANAGER = { ...ORG, slug: 'iron-house', privileges: ['memberships.manage'] };
  const quarter = (over = {}) => type({ name: 'Quarter', kind: 'one_time', termCount: 3, termUnit: 'month', priceMinor: 12000, ...over });
  function openWith(list, payments, { org = OWNER, readOnly = false } = {}) {
    orgService.getMembershipTypes.mockResolvedValue({ data: list });
    if (payments !== undefined) orgService.getGymPayments.mockResolvedValueOnce({ data: { payments } });
    render(
      <MemoryRouter>
        <MembershipTypesPanel org={org} readOnly={readOnly} />
      </MemoryRouter>,
    );
  }
  const addPaidOnce = async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Add a membership type' }));
    fireEvent.click(screen.getByRole('radio', { name: /One-time payment/ }));
  };

  it('with Square connected: ticked, said, sent with the type, and its row reads Sold in the app', async () => {
    orgService.createMembershipType.mockResolvedValue({ data: listOf({ types: [quarter({ soldInApp: true })] }) });
    openWith(listOf(), box());
    await addPaidOnce();
    type_('Name', 'Quarter');
    type_('Price (£)', '120');
    const tick = await screen.findByRole('checkbox', { name: /Sell in the app/ });
    await waitFor(() => expect(screen.getByText('Members can buy it in the app and pay through Square.')).toBeTruthy());
    expect(tick.disabled).toBe(false);
    fireEvent.click(tick);
    fireEvent.click(screen.getByRole('button', { name: 'Add membership type' }));
    await waitFor(() => expect(orgService.createMembershipType).toHaveBeenCalledTimes(1));
    expect(orgService.createMembershipType.mock.calls[0][1]).toMatchObject({ kind: 'one_time', priceMinor: 12000, soldInApp: true });
    const row = (await screen.findAllByRole('listitem'))[0];
    expect(within(row).getByText('Sold in the app')).toBeTruthy();
  });

  it('a line not ticked says nothing of the app, and a change keeps the tick it has', async () => {
    orgService.updateMembershipType.mockResolvedValue({ data: listOf({ types: [quarter({ soldInApp: true })] }) });
    openWith(listOf({ types: [type({ name: 'Gold Monthly' }), quarter({ soldInApp: true })] }), box());
    const rows = await screen.findAllByRole('listitem');
    await waitFor(() => expect(within(rows[1]).getByText('Sold in the app')).toBeTruthy());
    expect(within(rows[0]).queryByText('Sold in the app')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Edit Quarter' }));
    expect(screen.getByRole('checkbox', { name: /Sell in the app/ }).checked).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(orgService.updateMembershipType).toHaveBeenCalledTimes(1));
    expect(orgService.updateMembershipType.mock.calls[0][2]).toMatchObject({ soldInApp: true });
  });

  it('a repeating membership has the tick since 18k-iv, saying it renews on the card saved in the app; a trial never does', async () => {
    openWith(listOf(), box());
    fireEvent.click(await screen.findByRole('button', { name: 'Add a membership type' }));
    await waitFor(() => expect(orgService.getGymPayments).toHaveBeenCalled());
    expect(screen.getByRole('radio', { name: /Recurring/ }).checked).toBe(true);
    expect(screen.getByRole('checkbox', { name: /Sell in the app/ })).toBeTruthy();
    expect(await screen.findByText('Members can buy it in the app with a card they save there. It renews on that card.')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: /Trial/ }));
    expect(screen.queryByRole('checkbox', { name: /Sell in the app/ })).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: /Class pack/ }));
    expect(screen.getByRole('checkbox', { name: /Sell in the app/ })).toBeTruthy();
  });

  it('Square not connected, the owner: the tick is off, with Connect Square; a line already ticked says why members cannot buy it', async () => {
    openWith(listOf({ types: [quarter({ soldInApp: true })] }), box({ square: null }));
    const row = (await screen.findAllByRole('listitem'))[0];
    expect(await within(row).findByText("Members can't buy it in the app until Square is connected.")).toBeTruthy();
    expect(within(row).queryByText('Sold in the app')).toBeNull();
    expect(within(row).getByRole('link', { name: 'Connect Square' }).getAttribute('href')).toBe('/console/iron-house/settings#payments');
    await addPaidOnce();
    type_('Price (£)', '49.99');
    expect(screen.getByRole('checkbox', { name: /Sell in the app/ }).disabled).toBe(true);
    expect(screen.getByText('Connect Square to sell in the app.')).toBeTruthy();
    // Inside the form the button asks first: what was typed would be lost.
    fireEvent.click(screen.getByRole('button', { name: 'Connect Square' }));
    expect(screen.getByRole('link', { name: 'Leave this page' }).getAttribute('href')).toBe('/console/iron-house/settings#payments');
  });

  it('Square not connected, staff who cannot connect it: a sentence, no button', async () => {
    openWith(listOf({ types: [quarter({ soldInApp: true })] }), box({ square: null, canConnect: false }), { org: MANAGER });
    const row = (await screen.findAllByRole('listitem'))[0];
    expect(await within(row).findByText("Members can't buy it in the app until Square is connected.")).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Connect Square' })).toBeNull();
    await addPaidOnce();
    expect(screen.getByText('Only the owner can connect Square.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Connect Square' })).toBeNull();
  });

  it("Square's state not known: the form says only what the tick does, and the row only that it is on", async () => {
    // The Payments box never answers here (the mock's own default).
    openWith(listOf({ types: [quarter({ soldInApp: true })] }));
    const row = (await screen.findAllByRole('listitem'))[0];
    expect(within(row).getByText('Sell in the app: on')).toBeTruthy();
    expect(within(row).queryByText('Sold in the app')).toBeNull();
    await addPaidOnce();
    expect(screen.getByText('Lets members buy it in the app.')).toBeTruthy();
    expect(screen.queryByText('Members can buy it in the app and pay through Square.')).toBeNull();
    expect(screen.getByRole('checkbox', { name: /Sell in the app/ }).disabled).toBe(false);
  });

  it('a business with no plan with us: a ticked row says members cannot buy it, never Sold in the app, and offers no Square button', async () => {
    openWith(listOf({ types: [quarter({ soldInApp: true })] }), box(), { readOnly: true });
    const row = (await screen.findAllByRole('listitem'))[0];
    await waitFor(() => expect(orgService.getGymPayments).toHaveBeenCalled());
    expect(await within(row).findByText("Members can't buy it in the app until this gym has a plan.")).toBeTruthy();
    expect(within(row).queryByText('Sold in the app')).toBeNull();
    cleanup();
    // No plan and no Square: the sentence is the plan's, so no Connect Square beside it (re-check, N1).
    openWith(listOf({ types: [quarter({ soldInApp: true })] }), box({ square: null }), { readOnly: true });
    const again = (await screen.findAllByRole('listitem'))[0];
    await waitFor(() => expect(orgService.getGymPayments).toHaveBeenCalledTimes(2));
    expect(await within(again).findByText("Members can't buy it in the app until this gym has a plan.")).toBeTruthy();
    expect(within(again).queryByRole('link', { name: 'Connect Square' })).toBeNull();
  });

  it('a line already ticked can be unticked while Square is not connected', async () => {
    orgService.updateMembershipType.mockResolvedValue({ data: listOf({ types: [quarter()] }) });
    openWith(listOf({ types: [quarter({ soldInApp: true })] }), box({ square: null }));
    const row = (await screen.findAllByRole('listitem'))[0];
    await within(row).findByText("Members can't buy it in the app until Square is connected.");
    fireEvent.click(screen.getByRole('button', { name: 'Edit Quarter' }));
    const tick = screen.getByRole('checkbox', { name: /Sell in the app/ });
    expect(tick.disabled).toBe(false);
    fireEvent.click(tick);
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(orgService.updateMembershipType).toHaveBeenCalledTimes(1));
    expect(orgService.updateMembershipType.mock.calls[0][2]).toMatchObject({ soldInApp: false });
  });

  it('a free day pass ticked is refused before Save', async () => {
    openWith(listOf(), box());
    fireEvent.click(await screen.findByRole('button', { name: 'Add a membership type' }));
    fireEvent.click(screen.getByRole('radio', { name: /Day pass/ }));
    type_('Name', 'Drop-in');
    type_('Price (£)', '0');
    await waitFor(() => expect(screen.getByText('Members can buy it in the app and pay through Square.')).toBeTruthy());
    fireEvent.click(screen.getByRole('checkbox', { name: /Sell in the app/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Add membership type' }));
    expect(await screen.findByText("A free membership can't be sold in the app. Untick Sell in the app.")).toBeTruthy();
    expect(orgService.createMembershipType).not.toHaveBeenCalled();
  });
});

describe('a gym with no live plan', () => {
  it('still sees its list, says why nothing can be changed, and its buttons are off', async () => {
    const gold = type({ archivedAt: null });
    open(listOf({ types: [gold], archived: [type({ name: 'Old', archivedAt: '2026-10-04T10:00:00.000Z' })], archivedTotal: 1 }), { readOnly: true });
    expect(await screen.findByText('£49.99 every month')).toBeTruthy();
    expect(screen.getByText(readOnlyNote('gym'))).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add a membership type' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Edit Gold Monthly' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Archive Gold Monthly' }).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Show archived (1)' }));
    expect(screen.getByRole('button', { name: 'Put back Old' }).disabled).toBe(true);
  });
});
