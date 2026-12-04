// KWAZO's Business Terms in the console (ROADMAP Stage 4 item 15c): the box that shows each document to be read to
// its end and agreed to, opened for an owner when the console opens, and Settings' section.
//
// The worst thing these could do: let somebody who is not an owner agree for the business, or record a version
// nobody was shown. So for anybody but an owner nothing is drawn and the server is never asked; Agree stays shut until
// the document has been read to its end; and Agree sends the versions the box shows.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { BUSINESS_DOCUMENTS, BUSINESS_TERMS_CHANGED_MESSAGE, businessAgreedNow, legalDayText } from '@app/shared';

vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, orgService: { getBusinessTerms: vi.fn(), acceptBusinessTerms: vi.fn() } };
});

const { orgService } = await import('../../api/orgsApi');
const { BusinessTermsPanel, BusinessTermsPopup, TermsReader } = await import('./BusinessTerms');
const { SettingsSectionContext } = await import('./settingsSectionState');
const { useShellBoxOpen } = await import('./shellBoxes');
const { mockScrollBox } = await import('./__fixtures__/scrollBox');

// Each test its own business: the console and Settings share one answer per business, kept between draws.
let n = 0;
const ORG = () => {
  n += 1;
  return { id: `11111111-1111-4111-8111-${String(n).padStart(12, '0')}`, name: 'Iron House', orgType: 'gym', timezone: 'Europe/London', staffRole: 'owner', coOwner: false };
};
const AT = '2026-12-04T10:00:00.000Z';
const BT = BUSINESS_DOCUMENTS.businessTerms;
const DPA = BUSINESS_DOCUMENTS.dataAgreement;
const answer = (bt, dpa = bt) => ({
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

describe('the box: Agree once the document has been read to its end', () => {
  let box = null;
  beforeEach(() => {
    box = mockScrollBox();
  });
  const scrollTo = (at) => box.scrollTo(at);

  it('stays shut, and says why, until the end; then each document in turn, from its top', () => {
    const onAgree = vi.fn();
    inRouter(<TermsReader keys={['businessTerms', 'dataAgreement']} line="Read each one." finalLabel="Agree" onAgree={onAgree} onClose={() => {}} />);
    const reader = screen.getByTestId('terms-reader');
    const next = within(reader).getByRole('button', { name: 'Agree and continue' });
    expect(next.disabled).toBe(true);
    expect(within(reader).getByText('Scroll to the end to agree.')).toBeTruthy();
    scrollTo(900);
    expect(next.disabled).toBe(true);
    scrollTo(1400);
    expect(next.disabled).toBe(false);
    expect(within(reader).queryByText('Scroll to the end to agree.')).toBeNull();

    fireEvent.click(next);
    // The second document starts at its top, and is read to its end in its own right.
    expect(box.top()).toBe(0);
    expect(within(reader).getByRole('heading', { name: "KWAZO's Data Processing Agreement" })).toBeTruthy();
    expect(within(reader).getByText(`2 of 2 · Version ${DPA.version} · Last updated ${legalDayText(DPA.updatedOn)}`)).toBeTruthy();
    const agree = within(reader).getByRole('button', { name: 'Agree' });
    expect(agree.disabled).toBe(true);
    fireEvent.click(agree);
    expect(onAgree).not.toHaveBeenCalled();
    scrollTo(1400);
    fireEvent.click(agree);
    expect(onAgree).toHaveBeenCalledTimes(1);
  });

  it('a document read before Back is still read; Cancel changes nothing', () => {
    const onAgree = vi.fn();
    const onClose = vi.fn();
    inRouter(<TermsReader keys={['businessTerms', 'dataAgreement']} onAgree={onAgree} onClose={onClose} />);
    const reader = screen.getByTestId('terms-reader');
    scrollTo(1400);
    fireEvent.click(within(reader).getByRole('button', { name: 'Agree and continue' }));
    fireEvent.click(within(reader).getByRole('button', { name: 'Back' }));
    expect(within(reader).getByRole('heading', { name: "KWAZO's Business Terms" })).toBeTruthy();
    expect(within(reader).getByRole('button', { name: 'Agree and continue' }).disabled).toBe(false);
    fireEvent.click(within(reader).getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onAgree).not.toHaveBeenCalled();
  });
});

describe('the console: anybody but an owner', () => {
  it.each([
    ['a manager', 'manager'],
    ['a trainer', 'trainer'],
    ['a member', null],
  ])('%s sees nothing, and the server is never asked', async (_who, staffRole) => {
    inRouter(<BusinessTermsPopup org={{ ...ORG(), staffRole }} />);
    await Promise.resolve();
    expect(orgService.getBusinessTerms).not.toHaveBeenCalled();
    expect(screen.queryByTestId('business-terms-box')).toBeNull();
  });
});

describe('the console: an owner, a co-owner included', () => {
  it('nothing while the business has accepted the versions in force', async () => {
    orgService.getBusinessTerms.mockResolvedValue(DONE);
    const org = ORG();
    inRouter(<BusinessTermsPopup org={org} />);
    await waitFor(() => expect(orgService.getBusinessTerms).toHaveBeenCalledWith(org.id));
    expect(screen.queryByTestId('business-terms-box')).toBeNull();
    expect(screen.queryByTestId('business-terms-later')).toBeNull();
  });

  it.each([
    ['the owner', false],
    ['a co-owner', true],
  ])('%s: the box opens, each document is agreed to, and Agree sends the versions shown', async (_who, coOwner) => {
    orgService.getBusinessTerms.mockResolvedValue(NEVER);
    orgService.acceptBusinessTerms.mockResolvedValue(DONE);
    const org = { ...ORG(), coOwner };
    inRouter(<BusinessTermsPopup org={org} />);
    const scroll = mockScrollBox();
    await screen.findByTestId('business-terms-box');
    const inBox = () => within(screen.getByTestId('business-terms-box'));
    expect(inBox().getByText("Iron House hasn't accepted KWAZO's Business Terms and Data Processing Agreement yet. Read each one to the end, then agree to it for Iron House.")).toBeTruthy();
    expect(inBox().getByText(`1 of 2 · Version ${BT.version} · Last updated ${legalDayText(BT.updatedOn)}`)).toBeTruthy();
    // Shut until each document is read to its end.
    expect(inBox().getByRole('button', { name: 'Agree and continue' }).disabled).toBe(true);
    scroll.scrollTo(1400);
    fireEvent.click(inBox().getByRole('button', { name: 'Agree and continue' }));
    expect(orgService.acceptBusinessTerms).not.toHaveBeenCalled();
    expect(inBox().getByRole('button', { name: 'Agree' }).disabled).toBe(true);
    fireEvent.click(inBox().getByRole('button', { name: 'Agree' }));
    expect(orgService.acceptBusinessTerms).not.toHaveBeenCalled();
    scroll.scrollTo(1400);
    fireEvent.click(inBox().getByRole('button', { name: 'Agree' }));
    await waitFor(() => expect(orgService.acceptBusinessTerms).toHaveBeenCalledTimes(1));
    expect(orgService.acceptBusinessTerms).toHaveBeenCalledWith(org.id, businessAgreedNow());
    expect((await screen.findByTestId('business-terms-done')).textContent).toBe("You accepted KWAZO's Business Terms and Data Processing Agreement for Iron House.");
    expect(screen.queryByTestId('business-terms-box')).toBeNull();
  });

  it('Later closes it and leaves a line above the page; Review and accept opens it again', async () => {
    orgService.getBusinessTerms.mockResolvedValue(NEVER);
    inRouter(<BusinessTermsPopup org={ORG()} />);
    await screen.findByTestId('business-terms-box');
    fireEvent.click(within(screen.getByTestId('business-terms-box')).getByRole('button', { name: 'Later' }));
    expect(screen.queryByTestId('business-terms-box')).toBeNull();
    const line = screen.getByTestId('business-terms-later');
    expect(line.textContent).toContain("Iron House hasn't accepted KWAZO's Business Terms and Data Processing Agreement yet.");
    expect(orgService.acceptBusinessTerms).not.toHaveBeenCalled();
    fireEvent.click(within(line).getByRole('button', { name: 'Review and accept' }));
    expect(screen.getByTestId('business-terms-box')).toBeTruthy();
  });

  it('what was read before Later stays read when the box opens again', async () => {
    orgService.getBusinessTerms.mockResolvedValue(NEVER);
    const scroll = mockScrollBox();
    inRouter(<BusinessTermsPopup org={ORG()} />);
    await screen.findByTestId('business-terms-box');
    const inBox = () => within(screen.getByTestId('business-terms-box'));
    scroll.scrollTo(1400);
    fireEvent.click(inBox().getByRole('button', { name: 'Agree and continue' }));
    fireEvent.click(inBox().getByRole('button', { name: 'Back' }));
    fireEvent.click(inBox().getByRole('button', { name: 'Later' }));
    fireEvent.click(within(screen.getByTestId('business-terms-later')).getByRole('button', { name: 'Review and accept' }));
    expect(inBox().getByRole('button', { name: 'Agree and continue' }).disabled).toBe(false);
    fireEvent.click(inBox().getByRole('button', { name: 'Agree and continue' }));
    // The Data Processing Agreement was never read: still shut.
    expect(inBox().getByRole('button', { name: 'Agree' }).disabled).toBe(true);
  });

  it('one box at a time: none while the plan prompt or the size question is open, and it opens once that one closes', async () => {
    orgService.getBusinessTerms.mockResolvedValue(NEVER);
    function OtherBox({ open }) {
      useShellBoxOpen('plan', open);
      return null;
    }
    const org = ORG();
    const view = inRouter(
      <>
        <OtherBox open />
        <BusinessTermsPopup org={org} />
      </>,
    );
    await waitFor(() => expect(orgService.getBusinessTerms).toHaveBeenCalledWith(org.id));
    await Promise.resolve();
    expect(screen.queryByTestId('business-terms-box')).toBeNull();
    view.rerender(
      <MemoryRouter>
        <OtherBox open={false} />
        <BusinessTermsPopup org={org} />
      </MemoryRouter>,
    );
    expect(await screen.findByTestId('business-terms-box')).toBeTruthy();
  });

  it('one document changed: that one alone, what changes, and the day its new version takes effect for the business', async () => {
    const later = { ...answer(NOW, OLD) };
    later.data.businessTerms.documents[1].changes = "Cloudflare will also store your business's photos.";
    later.data.businessTerms.documents[1].takesEffectOn = '2099-01-10';
    orgService.getBusinessTerms.mockResolvedValue(later);
    inRouter(<BusinessTermsPopup org={ORG()} />);
    await screen.findByTestId('business-terms-box');
    expect(within(screen.getByTestId('business-terms-box')).getByRole('heading', { name: "KWAZO's Data Processing Agreement" })).toBeTruthy();
    expect(within(screen.getByTestId('business-terms-box')).queryByText(/of 2/)).toBeNull();
    expect(
      within(screen.getByTestId('business-terms-box')).getByText(
        "KWAZO's Data Processing Agreement has changed since Iron House accepted it. Cloudflare will also store your business's photos. The new version takes effect for Iron House on 10 January 2099. Read the new version to the end, then agree to it for Iron House.",
      ),
    ).toBeTruthy();
    expect(within(screen.getByTestId('business-terms-box')).getByRole('button', { name: 'Agree' })).toBeTruthy();
  });

  it('documents changed while the page was open: the server’s sentence, and Reload the page', async () => {
    orgService.getBusinessTerms.mockResolvedValue(NEVER);
    orgService.acceptBusinessTerms.mockRejectedValue({ response: { status: 409, data: { error: 'business_terms_changed', message: BUSINESS_TERMS_CHANGED_MESSAGE } } });
    inRouter(<BusinessTermsPopup org={ORG()} />);
    await screen.findByTestId('business-terms-box');
    fireEvent.click(within(screen.getByTestId('business-terms-box')).getByRole('button', { name: 'Agree and continue' }));
    fireEvent.click(within(screen.getByTestId('business-terms-box')).getByRole('button', { name: 'Agree' }));
    expect((await within(screen.getByTestId('business-terms-box')).findByRole('alert')).textContent).toBe(BUSINESS_TERMS_CHANGED_MESSAGE);
    expect(within(screen.getByTestId('business-terms-box')).getByRole('button', { name: 'Reload the page' })).toBeTruthy();
  });

  it('a read that fails draws nothing', async () => {
    orgService.getBusinessTerms.mockRejectedValue({ response: { status: 500, data: { message: 'Something went wrong.' } } });
    inRouter(<BusinessTermsPopup org={ORG()} />);
    await waitFor(() => expect(orgService.getBusinessTerms).toHaveBeenCalled());
    expect(screen.queryByTestId('business-terms-box')).toBeNull();
    expect(screen.queryByTestId('business-terms-later')).toBeNull();
  });
});

describe("Settings' section", () => {
  const inSettings = (org, report) =>
    inRouter(
      <SettingsSectionContext.Provider value={{ id: 'kwazo-business-terms', report, shown: true }}>
        <BusinessTermsPanel org={org} />
      </SettingsSectionContext.Provider>,
    );

  it('each document: its version, who accepted it and when, its tag, and Read', async () => {
    orgService.getBusinessTerms.mockResolvedValue(DONE);
    const report = vi.fn();
    inSettings(ORG(), report);
    const lines = await screen.findByTestId('business-terms-lines');
    expect(within(lines).getAllByText('Accepted by Kd Baruah on 4 December 2026.')).toHaveLength(2);
    expect(within(lines).getAllByText('Accepted')).toHaveLength(2);
    expect(within(lines).getAllByText(`Version ${BT.version} · Last updated ${legalDayText(BT.updatedOn)}`).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Review and accept' })).toBeNull();
    await waitFor(() => expect(report).toHaveBeenLastCalledWith('kwazo-business-terms', 'main', { line: 'Accepted', attention: false, unsaved: false }));

    // Read opens the document in the box, with Close and no Agree.
    fireEvent.click(within(lines).getByRole('button', { name: 'Read the Data Processing Agreement' }));
    await screen.findByTestId('business-terms-read');
    expect(within(screen.getByTestId('business-terms-read')).getByRole('heading', { name: "KWAZO's Data Processing Agreement" })).toBeTruthy();
    expect(within(screen.getByTestId('business-terms-read')).queryByRole('button', { name: /^Agree/ })).toBeNull();
    fireEvent.click(within(screen.getByTestId('business-terms-read')).getAllByRole('button', { name: 'Close' }).at(-1));
    expect(screen.queryByTestId('business-terms-read')).toBeNull();
  });

  it('while a version waits: its tag, Review and accept, and the sentence once agreed', async () => {
    orgService.getBusinessTerms.mockResolvedValue(answer(OLD));
    orgService.acceptBusinessTerms.mockResolvedValue(DONE);
    const report = vi.fn();
    const org = ORG();
    inSettings(org, report);
    const lines = await screen.findByTestId('business-terms-lines');
    expect(within(lines).getAllByText('New version')).toHaveLength(2);
    expect(lines.textContent).toContain('Version 0 accepted by Kd Baruah on 4 December 2026. Version 1 is waiting to be accepted.');
    await waitFor(() => expect(report).toHaveBeenLastCalledWith('kwazo-business-terms', 'main', { line: 'Waiting to be accepted', attention: false, unsaved: false }));
    const scroll = mockScrollBox();
    fireEvent.click(screen.getByRole('button', { name: 'Review and accept' }));
    const inBox = () => within(screen.getByTestId('business-terms-accept'));
    expect(inBox().getByRole('button', { name: 'Agree and continue' }).disabled).toBe(true);
    scroll.scrollTo(1400);
    fireEvent.click(inBox().getByRole('button', { name: 'Agree and continue' }));
    expect(inBox().getByRole('button', { name: 'Agree' }).disabled).toBe(true);
    scroll.scrollTo(1400);
    fireEvent.click(inBox().getByRole('button', { name: 'Agree' }));
    expect(await screen.findByTestId('business-terms-settings-done')).toBeTruthy();
    expect(orgService.acceptBusinessTerms).toHaveBeenCalledWith(org.id, businessAgreedNow());
    expect(screen.queryByTestId('business-terms-accept')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Review and accept' })).toBeNull();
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
