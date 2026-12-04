// KWAZO's Business Terms on Overview and in Settings (ROADMAP Stage 4 item 15c).
//
// The worst thing these could do: let somebody who is not an owner accept for the business, or record a version
// nobody was shown. So for anybody but an owner nothing is drawn and the server is never asked, and Accept sends the
// versions this page shows.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { BUSINESS_DOCUMENTS, BUSINESS_TERMS_CHANGED_MESSAGE, businessAgreedNow, legalDayText } from '@app/shared';

vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, orgService: { getBusinessTerms: vi.fn(), acceptBusinessTerms: vi.fn() } };
});

const { orgService } = await import('../../api/orgsApi');
const { BusinessTermsBox, BusinessTermsPanel, BusinessTermsTick } = await import('./BusinessTerms');
const { SettingsSectionContext } = await import('./settingsSectionState');

const ORG = { id: '11111111-1111-4111-8111-111111111111', name: 'Iron House', orgType: 'gym', timezone: 'Europe/London', staffRole: 'owner', coOwner: false };
const AT = '2026-12-04T10:00:00.000Z';
const BT = BUSINESS_DOCUMENTS.businessTerms;
const DPA = BUSINESS_DOCUMENTS.dataAgreement;
const answer = (accepted, acceptedBefore = accepted !== null) => ({
  data: {
    businessTerms: {
      documents: [
        { key: 'businessTerms', version: BT.version, updatedOn: BT.updatedOn, accepted },
        { key: 'dataAgreement', version: DPA.version, updatedOn: DPA.updatedOn, accepted },
      ],
      toAccept: accepted?.version !== BT.version,
      acceptedBefore,
    },
  },
});
const NEVER = answer(null);
const DONE = answer({ version: BT.version, at: AT, by: 'Kd Baruah' });

const inRouter = (ui) => render(<MemoryRouter>{ui}</MemoryRouter>);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('Overview: anybody but an owner', () => {
  it.each([
    ['a manager', { ...ORG, staffRole: 'manager' }],
    ['a trainer', { ...ORG, staffRole: 'trainer' }],
  ])('%s sees nothing, and the server is never asked', async (_who, org) => {
    inRouter(<BusinessTermsBox org={org} />);
    await Promise.resolve();
    expect(orgService.getBusinessTerms).not.toHaveBeenCalled();
    expect(screen.queryByTestId('business-terms-box')).toBeNull();
  });
});

describe('Overview: an owner', () => {
  it('nothing is drawn while the business has accepted the versions in force', async () => {
    orgService.getBusinessTerms.mockResolvedValue(DONE);
    inRouter(<BusinessTermsBox org={ORG} />);
    await waitFor(() => expect(orgService.getBusinessTerms).toHaveBeenCalledWith(ORG.id));
    expect(screen.queryByTestId('business-terms-box')).toBeNull();
  });

  it('reads each document over the page, accepts the versions shown, and says so in the same place', async () => {
    orgService.getBusinessTerms.mockResolvedValue(NEVER);
    orgService.acceptBusinessTerms.mockResolvedValue(DONE);
    inRouter(<BusinessTermsBox org={ORG} />);
    const box = await screen.findByTestId('business-terms-box');
    expect(within(box).getByText("Accept KWAZO's Business Terms")).toBeTruthy();
    expect(
      within(box).getByText("Iron House hasn't accepted KWAZO's Business Terms and Data Processing Agreement yet. Read them, then accept them for Iron House."),
    ).toBeTruthy();

    fireEvent.click(within(box).getByRole('button', { name: 'Read the Business Terms' }));
    const panel = await screen.findByTestId('business-doc-businessTerms');
    expect(within(panel).getByText(`Version ${BT.version} · Last updated ${legalDayText(BT.updatedOn)}`)).toBeTruthy();
    expect(within(panel).getByText("1. KWAZO's Commitments")).toBeTruthy();
    // A link to another document opens beside the page, so nothing behind it is lost.
    const privacy = within(panel).getAllByRole('link', { name: 'Privacy Policy' })[0];
    expect(privacy.getAttribute('target')).toBe('_blank');
    fireEvent.click(within(panel).getAllByRole('button', { name: 'Close' }).at(-1));
    await waitFor(() => expect(screen.queryByTestId('business-doc-businessTerms')).toBeNull());
    expect(orgService.acceptBusinessTerms).not.toHaveBeenCalled();

    fireEvent.click(within(box).getByRole('button', { name: 'Accept for Iron House' }));
    await waitFor(() => expect(orgService.acceptBusinessTerms).toHaveBeenCalledTimes(1));
    expect(orgService.acceptBusinessTerms).toHaveBeenCalledWith(ORG.id, businessAgreedNow());
    expect((await screen.findByTestId('business-terms-done')).textContent).toBe(
      "You accepted KWAZO's Business Terms and Data Processing Agreement for Iron House.",
    );
    expect(screen.queryByTestId('business-terms-box')).toBeNull();
  });

  it('a co-owner is asked too', async () => {
    orgService.getBusinessTerms.mockResolvedValue(NEVER);
    inRouter(<BusinessTermsBox org={{ ...ORG, coOwner: true }} />);
    expect(await screen.findByTestId('business-terms-box')).toBeTruthy();
  });

  it('documents changed while the page was open: the server’s sentence, and Reload the page', async () => {
    orgService.getBusinessTerms.mockResolvedValue(NEVER);
    orgService.acceptBusinessTerms.mockRejectedValue({ response: { status: 409, data: { error: 'business_terms_changed', message: BUSINESS_TERMS_CHANGED_MESSAGE } } });
    inRouter(<BusinessTermsBox org={ORG} />);
    const box = await screen.findByTestId('business-terms-box');
    fireEvent.click(within(box).getByRole('button', { name: 'Accept for Iron House' }));
    expect((await within(box).findByRole('alert')).textContent).toBe(BUSINESS_TERMS_CHANGED_MESSAGE);
    expect(within(box).getByRole('button', { name: 'Reload the page' })).toBeTruthy();
  });

  it('a read that fails draws nothing on Overview', async () => {
    orgService.getBusinessTerms.mockRejectedValue({ response: { status: 500, data: { message: 'Something went wrong.' } } });
    inRouter(<BusinessTermsBox org={ORG} />);
    await waitFor(() => expect(orgService.getBusinessTerms).toHaveBeenCalled());
    expect(screen.queryByTestId('business-terms-box')).toBeNull();
  });
});

describe("Settings' section", () => {
  const inSettings = (report) =>
    inRouter(
      <SettingsSectionContext.Provider value={{ id: 'kwazo-business-terms', report, shown: true }}>
        <BusinessTermsPanel org={ORG} />
      </SettingsSectionContext.Provider>,
    );

  it('says who accepted which version and when, and tells the side list', async () => {
    orgService.getBusinessTerms.mockResolvedValue(DONE);
    const report = vi.fn();
    inSettings(report);
    const lines = await screen.findByTestId('business-terms-lines');
    expect(within(lines).getAllByText('Accepted by Kd Baruah on 4 December 2026.')).toHaveLength(2);
    expect(within(lines).getAllByText(`Version ${BT.version} · Last updated ${legalDayText(BT.updatedOn)}`).length).toBeGreaterThan(0);
    expect(within(lines).getAllByText(`Version ${DPA.version} · Last updated ${legalDayText(DPA.updatedOn)}`).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Accept for Iron House' })).toBeNull();
    await waitFor(() => expect(report).toHaveBeenLastCalledWith('kwazo-business-terms', 'main', { line: 'Accepted', attention: false, unsaved: false }));

    // Each name opens its document.
    fireEvent.click(within(lines).getByRole('button', { name: 'Data Processing Agreement' }));
    expect(await screen.findByTestId('business-doc-dataAgreement')).toBeTruthy();
  });

  it('while a version waits: Accept, once, with no second set of Read buttons', async () => {
    orgService.getBusinessTerms.mockResolvedValue(NEVER);
    orgService.acceptBusinessTerms.mockResolvedValue(DONE);
    const report = vi.fn();
    inSettings(report);
    expect((await screen.findByTestId('business-terms-lines')).textContent).toContain('Not accepted yet.');
    await waitFor(() => expect(report).toHaveBeenLastCalledWith('kwazo-business-terms', 'main', { line: 'Waiting to be accepted', attention: false, unsaved: false }));
    expect(screen.queryByRole('button', { name: /^Read the/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Accept for Iron House' }));
    expect(await screen.findByTestId('business-terms-settings-done')).toBeTruthy();
    expect(orgService.acceptBusinessTerms).toHaveBeenCalledWith(ORG.id, businessAgreedNow());
    expect(screen.queryByRole('button', { name: 'Accept for Iron House' })).toBeNull();
  });

  it('a read that fails says so, with Try again, and marks the side list', async () => {
    orgService.getBusinessTerms.mockRejectedValueOnce({ response: { status: 500, data: { message: 'Something went wrong.' } } }).mockResolvedValue(DONE);
    const report = vi.fn();
    inSettings(report);
    await waitFor(() => expect(report).toHaveBeenLastCalledWith('kwazo-business-terms', 'main', { line: undefined, attention: true, unsaved: false }));
    fireEvent.click(await screen.findByRole('button', { name: /try again/i }));
    expect(await screen.findByTestId('business-terms-lines')).toBeTruthy();
  });
});

describe('the tick above Create', () => {
  it('starts unticked; reading a document never ticks it; the box ticks it', async () => {
    const onChange = vi.fn();
    inRouter(<BusinessTermsTick checked={false} onChange={onChange} itWord="gym" />);
    const tick = screen.getByTestId('terms-tick');
    expect(tick.textContent).toBe("I agree to KWAZO's Business Terms and Data Processing Agreement on behalf of this gym.");
    fireEvent.click(within(tick).getByRole('button', { name: 'Business Terms' }));
    expect(await screen.findByTestId('business-doc-businessTerms')).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText(/I agree to KWAZO/));
    expect(onChange).toHaveBeenCalledWith(true);
  });
});
