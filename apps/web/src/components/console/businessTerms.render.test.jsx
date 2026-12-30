// KWAZO's Business Terms in the console (ROADMAP Stage 4 items 15c and 15d), as business software asks for them: the
// tick, each document's name a link to read it; the line above the console's pages while a version waits, never a box
// that opens by itself; and Settings' section, where an owner ticks and presses Accept.
//
// The worst thing these could do: let somebody who is not an owner accept for the business, or record a version
// nobody agreed to. So for anybody but an owner nothing is drawn and the server is never asked; the tick is never
// ticked for them, and reading a document never ticks it; Accept stays shut until the tick; and Accept sends the
// versions shown.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { BUSINESS_DOCUMENTS, BUSINESS_TERMS_CHANGED_MESSAGE } from '@app/shared';
import { writtenDay } from '../../utils/dayAndTime';

vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, orgService: { getBusinessTerms: vi.fn(), acceptBusinessTerms: vi.fn() } };
});

const { orgService } = await import('../../api/orgsApi');
const { AgreeTick, BusinessTermsLine, BusinessTermsPanel } = await import('./BusinessTerms');
const { SettingsSectionContext } = await import('./settingsSectionState');

// Each test its own business: the console and Settings share one answer per business, kept between draws.
let n = 0;
const ORG = () => {
  n += 1;
  return {
    id: `11111111-1111-4111-8111-${String(n).padStart(12, '0')}`,
    slug: `iron-house-${String(n)}`,
    name: 'Iron House',
    orgType: 'gym',
    timezone: 'Europe/London',
    staffRole: 'owner',
    coOwner: false,
  };
};
const AT = '2026-12-04T10:00:00.000Z';
const BT = BUSINESS_DOCUMENTS.businessTerms;
const DPA = BUSINESS_DOCUMENTS.dataAgreement;
/** `dpa` left out is in the same state as `bt`: today's version of its own, an older one, or none. The two documents' versions
 *  move apart (Q6 moved the Business Terms to 2), so a person who accepted today's holds each document's own. */
const answer = (bt, dpa = bt !== null && bt.version === BT.version ? { ...bt, version: DPA.version } : bt) => ({
  data: {
    businessTerms: {
      documents: [
        { key: 'businessTerms', version: BT.version, updatedOn: BT.updatedOn, changes: BT.changes, accepted: bt, takesEffectOn: null },
        { key: 'dataAgreement', version: DPA.version, updatedOn: DPA.updatedOn, changes: DPA.changes, accepted: dpa, takesEffectOn: null },
      ],
      toAccept: bt?.version !== BT.version || dpa?.version !== DPA.version,
      acceptedBefore: bt !== null || dpa !== null,
    },
  },
});
const NOW = { version: BT.version, at: AT, by: 'Kd Baruah' };
const OLD = { version: '0', at: AT, by: 'Kd Baruah' };
const NEVER = answer(null);
const DONE = answer(NOW);

const inRouter = (ui) => render(<MemoryRouter>{ui}</MemoryRouter>);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe('the tick', () => {
  it('starts unticked; a document’s name opens it to read and never ticks; the tick says so', () => {
    const onChange = vi.fn();
    inRouter(<AgreeTick keys={['businessTerms', 'dataAgreement']} forName="Iron House" checked={false} onChange={onChange} />);
    const tick = screen.getByTestId('terms-tick');
    expect(tick.textContent).toBe("I agree to KWAZO's Business Terms and Data Processing Agreement for Iron House.");
    expect(within(tick).getByRole('checkbox').checked).toBe(false);

    fireEvent.click(within(tick).getByRole('button', { name: 'Data Processing Agreement' }));
    const reading = screen.getByTestId('terms-tick-read');
    expect(within(reading).getByRole('heading', { name: "KWAZO's Data Processing Agreement" })).toBeTruthy();
    expect(within(reading).getByText(`Version ${DPA.version} · Last updated ${writtenDay(DPA.updatedOn)}`)).toBeTruthy();
    expect(within(reading).queryByRole('button', { name: /^Agree|^Accept/ })).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(within(reading).getAllByRole('button', { name: 'Close' }).at(-1));
    expect(screen.queryByTestId('terms-tick-read')).toBeNull();

    fireEvent.click(within(tick).getByRole('checkbox'));
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it.each([
    ['one new version', ['dataAgreement'], "I agree to the new version of KWAZO's Data Processing Agreement for Iron House."],
    ['both new versions', ['businessTerms', 'dataAgreement'], "I agree to the new versions of KWAZO's Business Terms and Data Processing Agreement for Iron House."],
  ])('%s', (_case, keys, words) => {
    inRouter(<AgreeTick keys={keys} renewed forName="Iron House" checked={false} onChange={() => {}} />);
    expect(screen.getByTestId('terms-tick').textContent).toBe(words);
  });
});

describe('the console: anybody but an owner', () => {
  it.each([
    ['a manager', 'manager'],
    ['a trainer', 'trainer'],
    ['a member', null],
  ])('%s sees nothing, and the server is never asked', async (_who, staffRole) => {
    inRouter(<BusinessTermsLine org={{ ...ORG(), staffRole }} />);
    await Promise.resolve();
    expect(orgService.getBusinessTerms).not.toHaveBeenCalled();
    expect(screen.queryByTestId('business-terms-line')).toBeNull();
  });
});

describe('the console: an owner, a co-owner included', () => {
  it('nothing while the business has accepted the versions in force', async () => {
    orgService.getBusinessTerms.mockResolvedValue(DONE);
    const org = ORG();
    inRouter(<BusinessTermsLine org={org} />);
    await waitFor(() => expect(orgService.getBusinessTerms).toHaveBeenCalledWith(org.id));
    expect(screen.queryByTestId('business-terms-line')).toBeNull();
  });

  it.each([
    ['the owner', false],
    ['a co-owner', true],
  ])('%s: a line above the page, no box, and Review and accept opens Settings’ section', async (_who, coOwner) => {
    orgService.getBusinessTerms.mockResolvedValue(NEVER);
    const org = { ...ORG(), coOwner };
    inRouter(<BusinessTermsLine org={org} />);
    const line = await screen.findByTestId('business-terms-line');
    expect(line.textContent).toContain("Iron House hasn't accepted KWAZO's Business Terms and Data Processing Agreement yet.");
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(within(line).getByRole('link', { name: 'Review and accept' }).getAttribute('href')).toBe(`/console/${org.slug}/settings#kwazo-business-terms`);
    expect(orgService.acceptBusinessTerms).not.toHaveBeenCalled();
  });

  it('one document changed, its owners emailed: what changed and the day it takes effect for the business', async () => {
    const later = answer(NOW, OLD);
    later.data.businessTerms.documents[1].takesEffectOn = '2099-01-10';
    orgService.getBusinessTerms.mockResolvedValue(later);
    inRouter(<BusinessTermsLine org={ORG()} />);
    expect((await screen.findByTestId('business-terms-line')).textContent).toContain(
      "KWAZO's Data Processing Agreement has changed. The new version takes effect for Iron House on 10 Jan 2099.",
    );
  });

  it('a read that fails draws nothing', async () => {
    orgService.getBusinessTerms.mockRejectedValue({ response: { status: 500, data: { message: 'Something went wrong.' } } });
    inRouter(<BusinessTermsLine org={ORG()} />);
    await waitFor(() => expect(orgService.getBusinessTerms).toHaveBeenCalled());
    expect(screen.queryByTestId('business-terms-line')).toBeNull();
  });
});

describe("Settings' section", () => {
  const section = (org, report) => (
    <SettingsSectionContext.Provider value={{ id: 'kwazo-business-terms', report, shown: true }}>
      <BusinessTermsPanel org={org} />
    </SettingsSectionContext.Provider>
  );
  const inSettings = (org, report) => inRouter(section(org, report));

  it('each document: its version, who accepted it and when, its tag, and Read', async () => {
    orgService.getBusinessTerms.mockResolvedValue(DONE);
    const report = vi.fn();
    inSettings(ORG(), report);
    const lines = await screen.findByTestId('business-terms-lines');
    expect(within(lines).getAllByText('Accepted by Kd Baruah on 4 Dec 2026.')).toHaveLength(2);
    expect(within(lines).getAllByText('Accepted')).toHaveLength(2);
    expect(within(lines).getAllByText(`Version ${BT.version} · Last updated ${writtenDay(BT.updatedOn)}`).length).toBeGreaterThan(0);
    expect(screen.queryByTestId('business-terms-accept')).toBeNull();
    await waitFor(() => expect(report).toHaveBeenLastCalledWith('kwazo-business-terms', 'main', { line: 'Accepted', attention: false, unsaved: false }));

    // Read opens the document in a box, with Close and nothing to agree to.
    fireEvent.click(within(lines).getByRole('button', { name: 'Read the Data Processing Agreement' }));
    await screen.findByTestId('business-terms-read');
    expect(within(screen.getByTestId('business-terms-read')).getByRole('heading', { name: "KWAZO's Data Processing Agreement" })).toBeTruthy();
    expect(within(screen.getByTestId('business-terms-read')).queryByRole('button', { name: /^Agree|^Accept/ })).toBeNull();
    fireEvent.click(within(screen.getByTestId('business-terms-read')).getAllByRole('button', { name: 'Close' }).at(-1));
    expect(screen.queryByTestId('business-terms-read')).toBeNull();
  });

  it.each([
    ['the owner', false],
    ['a co-owner', true],
  ])('while a version waits, %s: what changed, the tick, Accept shut until ticked, the versions shown sent', async (_who, coOwner) => {
    orgService.getBusinessTerms.mockResolvedValue(answer(OLD));
    orgService.acceptBusinessTerms.mockResolvedValue(DONE);
    const report = vi.fn();
    const org = { ...ORG(), coOwner };
    inSettings(org, report);
    const lines = await screen.findByTestId('business-terms-lines');
    expect(within(lines).getAllByText('New version')).toHaveLength(2);
    // Each document's own waiting version (the Business Terms' and the Data Processing Agreement's move apart).
    for (const doc of [BT, DPA]) expect(lines.textContent).toContain(`Version 0 accepted by Kd Baruah on 4 Dec 2026. Version ${doc.version} is waiting to be accepted.`);
    expect(within(screen.getByTestId('business-doc-dataAgreement')).getByText(/^Version \S+ · Last updated /).textContent).toBe(`Version ${DPA.version} · Last updated ${writtenDay(DPA.updatedOn)}`);
    await waitFor(() => expect(report).toHaveBeenLastCalledWith('kwazo-business-terms', 'main', { line: 'Waiting to be accepted', attention: false, unsaved: false }));

    const box = within(screen.getByTestId('business-terms-accept'));
    expect(box.getByText(/^KWAZO's Business Terms and Data Processing Agreement have changed since Iron House accepted them\./)).toBeTruthy();
    expect(screen.getByTestId('terms-tick').textContent).toBe(
      "I agree to the new versions of KWAZO's Business Terms and Data Processing Agreement for Iron House.",
    );
    const accept = box.getByRole('button', { name: 'Accept' });
    expect(accept.disabled).toBe(true);
    fireEvent.click(accept);
    // Reading a document never ticks.
    fireEvent.click(within(screen.getByTestId('terms-tick')).getByRole('button', { name: 'Business Terms' }));
    fireEvent.click(within(screen.getByTestId('terms-tick-read')).getAllByRole('button', { name: 'Close' }).at(-1));
    expect(accept.disabled).toBe(true);
    expect(orgService.acceptBusinessTerms).not.toHaveBeenCalled();

    fireEvent.click(box.getByRole('checkbox'));
    fireEvent.click(box.getByRole('button', { name: 'Accept' }));
    await waitFor(() => expect(orgService.acceptBusinessTerms).toHaveBeenCalledTimes(1));
    // The versions sent are the ones the section showed.
    const shown = (key) =>
      /^Version (\S+) · Last updated /.exec(within(screen.getByTestId(`business-doc-${key}`)).getByText(/^Version \S+ · Last updated /).textContent)?.[1];
    expect(orgService.acceptBusinessTerms).toHaveBeenCalledWith(org.id, { businessTerms: shown('businessTerms'), dataAgreement: shown('dataAgreement') });
    expect(shown('businessTerms')).toBe(BUSINESS_DOCUMENTS.businessTerms.version);
    expect((await screen.findByTestId('business-terms-settings-done')).textContent).toBe(
      "You accepted KWAZO's Business Terms and Data Processing Agreement for Iron House.",
    );
    expect(screen.queryByTestId('business-terms-accept')).toBeNull();
  });

  it('an Accept in Settings takes the line above the page away', async () => {
    orgService.getBusinessTerms.mockResolvedValue(NEVER);
    orgService.acceptBusinessTerms.mockResolvedValue(DONE);
    const org = ORG();
    inRouter(
      <>
        <BusinessTermsLine org={org} />
        {section(org, vi.fn())}
      </>,
    );
    await screen.findByTestId('business-terms-line');
    const box = within(await screen.findByTestId('business-terms-accept'));
    fireEvent.click(box.getByRole('checkbox'));
    fireEvent.click(box.getByRole('button', { name: 'Accept' }));
    await screen.findByTestId('business-terms-settings-done');
    expect(screen.queryByTestId('business-terms-line')).toBeNull();
  });

  it('documents changed while the page was open: the server’s sentence, and Reload the page', async () => {
    orgService.getBusinessTerms.mockResolvedValue(NEVER);
    orgService.acceptBusinessTerms.mockRejectedValue({ response: { status: 409, data: { error: 'business_terms_changed', message: BUSINESS_TERMS_CHANGED_MESSAGE } } });
    inSettings(ORG(), vi.fn());
    const box = within(await screen.findByTestId('business-terms-accept'));
    fireEvent.click(box.getByRole('checkbox'));
    fireEvent.click(box.getByRole('button', { name: 'Accept' }));
    expect((await box.findByRole('alert')).textContent).toBe(BUSINESS_TERMS_CHANGED_MESSAGE);
    expect(box.getByRole('button', { name: 'Reload the page' })).toBeTruthy();
    expect(screen.queryByTestId('business-terms-settings-done')).toBeNull();
  });

  it('a read that fails says so, with Try again, and marks the side list', async () => {
    orgService.getBusinessTerms.mockRejectedValueOnce({ response: { status: 500, data: { message: 'Something went wrong.' } } }).mockResolvedValue(DONE);
    const report = vi.fn();
    inSettings(ORG(), report);
    await waitFor(() => expect(report).toHaveBeenLastCalledWith('kwazo-business-terms', 'main', { line: undefined, attention: true, unsaved: false }));
    fireEvent.click(await screen.findByRole('button', { name: /try again/i }));
    expect(await screen.findByTestId('business-terms-lines')).toBeTruthy();
  });
});
