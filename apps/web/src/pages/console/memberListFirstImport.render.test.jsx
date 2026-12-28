// A business's first import: the list stops being empty while the box is open, and the page is drawn again as a list.
// The box must stay on its last screen ("2 members imported"), or its owner imports the same file twice.
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { memberListEntriesPageSchema, memberListViewSchema } from '@app/shared';

vi.mock('./MemberListUpload', () => ({
  default: function UploadStub({ onImported, onClose }) {
    const [done, setDone] = useState(false);
    return (
      <div role="dialog" aria-label="Import members">
        <p>{done ? '2 members imported' : 'Drop your file here'}</p>
        <button type="button" onClick={() => { setDone(true); onImported(); }}>Import 2 members</button>
        <button type="button" onClick={onClose}>Close the box</button>
      </div>
    );
  },
}));
vi.mock('./MemberListPerson', () => ({ default: () => null }));
vi.mock('../../api/orgsApi', async (importOriginal) => ({
  ...(await importOriginal()),
  orgService: { getMemberList: vi.fn(), getMemberListEntries: vi.fn(), getGymTags: vi.fn() },
}));

const { orgService } = await import('../../api/orgsApi');
const MemberListPanel = (await import('./MemberListPanel')).default;

const GYM = '11111111-1111-4111-8111-111111111111';
const listOf = (entries) => ({
  data: {
    list: memberListViewSchema.parse({
      hasList: entries > 0, version: entries > 0 ? 1 : 0, lastConfirmedAt: null, counts: { entries, inApp: 0, canBeInvited: entries, noEmail: 0, former: 0 },
      statuses: [], membershipTypes: [], paymentStatuses: [], fields: [], appWords: [],
    }),
  },
});
const ada = {
  entryId: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', fullName: 'Ada Lovelace', email: 'ada@example.com', phone: null, memberNumber: null, status: 'Active', membershipType: null, joinedOn: null,
  endsOn: null, endsOnKind: null, paymentStatus: null, dateOfBirth: null, formerAt: null, source: 'upload', inApp: false, invitation: null,
  app: { word: 'not_in_app', tone: 'grey', at: null, line: 'Not in the app', lineTone: 'plain' },
};
const pageOf = (entries) => ({ data: { page: memberListEntriesPageSchema.parse({ total: entries.length, entries, cursor: null }) } });

beforeEach(() => {
  orgService.getMemberList.mockResolvedValue(listOf(0));
  orgService.getMemberListEntries.mockResolvedValue(pageOf([]));
  orgService.getGymTags.mockResolvedValue({ data: { tags: [] } });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("a business's first import", () => {
  it('ends on what was imported, with the list behind it, and closes only when it is closed', async () => {
    render(<MemberListPanel gymId={GYM} gym={{ id: GYM, name: 'Harbour', slug: 'harbour', timezone: 'Europe/London' }} words={{ people: 'members', person: 'member', peopleCap: 'Members', it: 'gym' }} readOnly={false} refreshKey={0} onRosterChanged={() => {}} />);
    await screen.findByText('Your list is empty');
    fireEvent.click(screen.getByRole('button', { name: 'Import members' }));
    orgService.getMemberList.mockResolvedValue(listOf(1));
    orgService.getMemberListEntries.mockResolvedValue(pageOf([ada]));
    fireEvent.click(screen.getByRole('button', { name: 'Import 2 members' }));
    await screen.findByText('Ada Lovelace');
    expect(screen.queryByText('Drop your file here')).toBeNull();
    expect(screen.getByText('2 members imported')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close the box' }));
    expect(screen.queryByRole('dialog', { name: 'Import members' })).toBeNull();
  });
});
