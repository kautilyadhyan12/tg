// Ready-made messages in the Send message box (spec Part 3 §16.10; ROADMAP 28b with 28c).
// The worst things, first: a message pressed with "[day]" still in it, and an offer pressed
// for somebody who already had three this week. Then the question for words typed from an
// empty box, the list by country, and a business's own saved, changed and removed.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { GYM_READY_MADE_WORDS, gymGroupMessageDoneResponseSchema, gymGroupMessagePreviewSchema, gymOwnReadyMadeSavedResponseSchema, gymReadyMadeResponseSchema } from '@app/shared';

vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    orgService: {
      previewGroupMessage: vi.fn(),
      sendGroupMessage: vi.fn(),
      getReadyMade: vi.fn(),
      saveReadyMade: vi.fn(),
      changeReadyMade: vi.fn(),
      removeReadyMade: vi.fn(),
    },
  };
});

const { orgService } = await import('../../api/orgsApi');
const MemberListMessage = (await import('./MemberListMessage')).default;

const GYM = '11111111-1111-4111-8111-111111111111';
const ADA = { entryId: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', name: 'Ada Lovelace' };
const BEN = { entryId: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002', name: 'Ben Carter' };
const OWN = 'cccccccc-cccc-4ccc-8ccc-000000000001';
const TICKED = { kind: 'ticked', entryIds: [ADA.entryId, BEN.entryId] };

/** Ada and Ben can get a message; Ben has had three offers this week unless told otherwise. */
const previewOf = (more = {}) =>
  gymGroupMessagePreviewSchema.parse({
    selected: 2,
    sendCount: 2,
    send: [ADA, BEN],
    kept: [],
    sendDigest: 'box-notice',
    news: { sendCount: 1, send: [ADA], weekFull: { count: 1, people: [BEN] }, sendDigest: 'box-news' },
    leftToday: 3,
    noticesLeftToday: 5,
    ...more,
  });
const listOf = (more = {}) => ({ data: gymReadyMadeResponseSchema.parse({ readyMade: { own: [], country: 'IN', cardsInApp: false, ...more } }) });
const own = (more = {}) => ({ id: OWN, title: 'Locker keys', kind: 'notice', words: 'Lockers are emptied on [day]. Please take your things home.', ...more });
const refusal = (status, data) => Object.assign(new Error('refused'), { response: { status, data } });

const draw = () =>
  render(
    <MemoryRouter>
      <MemberListMessage gymId={GYM} selection={TICKED} picked={2} onSelectionChanged={vi.fn()} onInvite={vi.fn()} onOpenPerson={vi.fn()} onClose={vi.fn()} />
    </MemoryRouter>,
  );
const open = async (preview = previewOf(), list = listOf()) => {
  orgService.previewGroupMessage.mockResolvedValue({ data: { preview } });
  orgService.getReadyMade.mockResolvedValue(list);
  draw();
  const box = within(await screen.findByTestId('message-box'));
  await box.findByTestId('message-send');
  return box;
};
const field = (box) => box.getByLabelText('Your message');
const type = (box, words) => fireEvent.change(field(box), { target: { value: words } });
const openList = async (box) => {
  fireEvent.click(box.getByTestId('message-ready-open'));
  return within(await box.findByTestId('ready-list'));
};
const pick = async (box, key) => {
  const list = await openList(box);
  fireEvent.click(list.getByTestId(`ready-app-${key}`));
};
const press = (box) => box.getByTestId('message-press');

beforeEach(() => {
  vi.resetAllMocks();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('ready-made messages in Send message', () => {
  it('THE WORST THING: a ready-made message cannot be sent with a blank left in it; filled in, it goes as a notice with the words as typed', async () => {
    const box = await open();
    await pick(box, 'closed-holiday');
    // The words are in the box, the first blank selected so typing replaces it.
    expect(field(box).value).toBe("We're closed on [day] for [holiday]. We open again on [next day] at [time].");
    expect(field(box).value.slice(field(box).selectionStart, field(box).selectionEnd)).toBe('[day]');
    expect(box.getByTestId('message-blanks').textContent).toBe('Replace [day], [holiday], [next day] and [time] with your own words, then send.');
    expect(box.getByTestId('message-kind').textContent).toBe("Notice Everyone gets it, however many offers or greetings they've had this week.");
    expect(press(box).textContent).toBe('Send to 2 people');
    expect(press(box).disabled).toBe(true);
    fireEvent.click(press(box));
    // Half filled in: only what is left is named, and still nothing can go.
    type(box, "We're closed on Monday 9 November for Diwali. We open again on [next day] at 6am.");
    expect(box.getByTestId('message-blanks').textContent).toBe('Replace [next day] with your own words, then send.');
    expect(press(box).disabled).toBe(true);
    // A bracket left behind is named too.
    type(box, "We're closed on Monday 9 November for Diwali. We open again on [Tuesday at 6am.");
    expect(box.getByTestId('message-blanks').textContent).toBe('Take the [ out of your message, then send.');
    expect(press(box).disabled).toBe(true);
    expect(orgService.sendGroupMessage).not.toHaveBeenCalled();

    type(box, "We're closed on Monday 9 November for Diwali. We open again on Tuesday at 6am.");
    expect(box.queryByTestId('message-blanks')).toBeNull();
    // Its words changed, it is still a notice: the box does not ask.
    expect(box.queryByTestId('message-kind-ask')).toBeNull();
    orgService.sendGroupMessage.mockResolvedValue({ data: gymGroupMessageDoneResponseSchema.parse({ done: { sent: 2, kept: [], leftToday: 3, noticesLeftToday: 4 } }) });
    fireEvent.click(press(box));
    await box.findByTestId('message-done');
    expect(orgService.sendGroupMessage.mock.calls).toEqual([
      [
        GYM,
        {
          selection: TICKED,
          kind: 'notice',
          body: "We're closed on Monday 9 November for Diwali. We open again on Tuesday at 6am.",
          sendCount: 2,
          sendDigest: 'box-notice',
          key: expect.stringMatching(/^[0-9a-f-]{36}$/),
        },
      ],
    ]);
  });

  it('THE WORST THING: an offer or greeting names who already had three this week and is pressed only for the others; a notice goes to everyone', async () => {
    const box = await open();
    await pick(box, 'personal-training');
    expect(box.getByTestId('message-send').textContent).toContain('1 person will get this message');
    expect(within(box.getByTestId('message-names-send')).queryByText('Ben Carter')).toBeNull();
    expect(box.getByTestId('message-kept-week_full').textContent).toContain('1 · Already had 3 offers or greetings from you this week. They can get the next one from Monday.');
    expect(within(box.getByTestId('message-names-week_full')).getByText('Ben Carter')).toBeTruthy();
    expect(box.getByTestId('message-kind').textContent).toBe('Offer or greeting A member gets at most 3 offers or greetings a week from you, Monday to Sunday.');
    expect(press(box).textContent).toBe('Send to 1 person');
    orgService.sendGroupMessage.mockResolvedValue({ data: gymGroupMessageDoneResponseSchema.parse({ done: { sent: 1, kept: [{ reason: 'week_full', count: 1 }], leftToday: 2, noticesLeftToday: 5 } }) });
    fireEvent.click(press(box));
    expect((await box.findByTestId('message-done')).textContent).toBe("Message sent to 1 person. 1 didn't get it.");
    expect(orgService.sendGroupMessage.mock.calls[0]?.[1]).toMatchObject({ kind: 'news', sendCount: 1, sendDigest: 'box-news' });

    cleanup();
    const notice = await open();
    await pick(notice, 'class-cancelled');
    expect(notice.queryByTestId('message-kept')).toBeNull();
    expect(press(notice).textContent).toBe('Send to 2 people');
    // Everybody had three: an offer reaches nobody and has no Send; a notice still goes.
    cleanup();
    const none = await open(previewOf({ news: { sendCount: 0, send: [], weekFull: { count: 2, people: [ADA, BEN] }, sendDigest: 'box-none' } }));
    await pick(none, 'new-equipment');
    expect(none.getByTestId('message-nobody').textContent).toBe('Nobody you selected can get an offer or greeting until Monday. A notice still goes to them.');
    expect(none.queryByTestId('message-press')).toBeNull();
    expect(field(none)).toBeTruthy();
  });

  it('words typed from an empty box ask whether everyone needs to know it today, and Send waits for the answer; an empty box asks again', async () => {
    const box = await open();
    expect(box.queryByTestId('message-kind-ask')).toBeNull();
    type(box, 'The sauna is fixed.');
    const ask = within(box.getByTestId('message-kind-ask'));
    expect(ask.getByText('Does everyone you selected need to know this today?')).toBeTruthy();
    expect(ask.getAllByRole('radio').map((r) => r.textContent)).toEqual([
      "Yes, it's a noticeSuch as closed, a class cancelled or moved, or fees due. Everyone gets it.",
      "No, it's an offer or greetingSuch as an offer, an event or festival wishes. A member gets at most 3 a week from you.",
    ]);
    expect(press(box).disabled).toBe(true);
    fireEvent.click(box.getByTestId('kind-news'));
    expect(box.getByTestId('kind-news').getAttribute('aria-checked')).toBe('true');
    expect(press(box).disabled).toBe(false);
    expect(press(box).textContent).toBe('Send to 1 person');
    fireEvent.click(box.getByTestId('kind-notice'));
    expect(press(box).textContent).toBe('Send to 2 people');
    // Emptied, the box forgets the answer: new words are asked about again.
    type(box, '');
    type(box, 'New towels in the changing rooms.');
    expect(box.getByTestId('kind-notice').getAttribute('aria-checked')).toBe('false');
    expect(press(box).disabled).toBe(true);
  });

  it('a pick over words staff typed asks first, under the message pressed; over a pick left as it was, it does not', async () => {
    const box = await open();
    type(box, 'My own words.');
    let list = await openList(box);
    fireEvent.click(list.getByTestId('ready-app-lost-property'));
    const ask = within(list.getByTestId('ready-replace'));
    expect(ask.getByText('Replace the words in your message with “Lost property”?')).toBeTruthy();
    fireEvent.click(ask.getByRole('button', { name: 'Keep mine' }));
    expect(list.queryByTestId('ready-replace')).toBeNull();
    fireEvent.click(box.getByTestId('ready-back'));
    expect(field(box).value).toBe('My own words.');
    list = await openList(box);
    fireEvent.click(list.getByTestId('ready-app-lost-property'));
    fireEvent.click(list.getByTestId('ready-replace-yes'));
    expect(field(box).value).toBe("We found [item] left behind on [day]. If it's yours, please ask at the front desk.");
    // Left as it was, another pick replaces it at once.
    list = await openList(box);
    fireEvent.click(list.getByTestId('ready-app-maintenance'));
    expect(list.queryByTestId('ready-replace')).toBeNull();
    expect(field(box).value.startsWith('[Area] will be closed for maintenance')).toBe(true);
  });

  it("the list is the business's: its own first, its country's festivals, and Save your card only where it takes cards in the app", async () => {
    const box = await open(previewOf(), listOf({ own: [own()], country: 'US', cardsInApp: true }));
    const list = await openList(box);
    expect(box.getByText('Ready-made messages', { selector: 'p' })).toBeTruthy();
    // A button for each group at the top, the business's own first.
    expect(within(list.getByTestId('ready-jump')).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Yours',
      'Closed days',
      'Timetable',
      'Offers',
      'Festivals',
      'Events and challenges',
      'Around the place',
      'Payments and the app',
    ]);
    expect(list.getAllByRole('heading').map((h) => h.textContent)).toEqual([
      'Your ready-made messages',
      'Closed days',
      'Timetable',
      'Offers',
      'Festivals',
      'Events and challenges',
      'Around the place',
      'Payments and the app',
    ]);
    const festivals = within(list.getByTestId('ready-group-festivals'));
    expect(festivals.getAllByRole('button').map((b) => b.querySelector('.c-w6')?.textContent)).toEqual([
      'Happy New Year',
      'Festival wishes',
      'Happy Thanksgiving',
      'Happy holidays',
      'Fourth of July',
    ]);
    expect(list.getByTestId('ready-app-save-your-card')).toBeTruthy();
    cleanup();
    const india = await open(previewOf(), listOf({ country: 'IN', cardsInApp: false }));
    const indiaList = await openList(india);
    expect(indiaList.queryByTestId('ready-group-own')).toBeNull();
    expect(indiaList.getByTestId('ready-app-diwali')).toBeTruthy();
    expect(indiaList.queryByTestId('ready-app-thanksgiving')).toBeNull();
    expect(indiaList.queryByTestId('ready-app-save-your-card')).toBeNull();
  });

  it('a list that cannot be read says so, and Try again reads it again', async () => {
    orgService.previewGroupMessage.mockResolvedValue({ data: { preview: previewOf() } });
    orgService.getReadyMade.mockRejectedValueOnce(refusal(500, {})).mockResolvedValueOnce(listOf());
    draw();
    const box = within(await screen.findByTestId('message-box'));
    await box.findByTestId('message-send');
    fireEvent.click(box.getByTestId('message-ready-open'));
    expect((await box.findByRole('alert')).textContent).toBe("We couldn't load your ready-made messages.");
    fireEvent.click(box.getByRole('button', { name: 'Try again' }));
    expect(await box.findByTestId('ready-list')).toBeTruthy();
    expect(orgService.getReadyMade).toHaveBeenCalledTimes(2);
  });

  it('Save as ready-made keeps the words under a title with their kind, and says where it is', async () => {
    // A business with one of its own already, whose title comes first.
    const bank = { id: 'cccccccc-cccc-4ccc-8ccc-000000000009', title: 'Bank holiday hours', kind: 'notice', words: 'We open at [time] on [day].' };
    const box = await open(previewOf(), listOf({ own: [bank] }));
    type(box, '  Lockers are emptied on [day].  ');
    fireEvent.click(box.getByTestId('message-save-open'));
    fireEvent.change(box.getByTestId('message-save-title'), { target: { value: 'Locker keys' } });
    // Not yet said whether it is a notice: nothing is asked of the server.
    fireEvent.click(box.getByTestId('message-save-yes'));
    expect(within(box.getByTestId('message-save-form')).getByRole('alert').textContent).toBe(
      'Answer the question above first: does everyone you selected need to know this today?',
    );
    expect(orgService.saveReadyMade).not.toHaveBeenCalled();
    fireEvent.click(box.getByTestId('kind-notice'));
    // The server's refusal, in its words, in the same place.
    orgService.saveReadyMade.mockRejectedValueOnce(refusal(409, { error: 'ready_made_title_taken', message: GYM_READY_MADE_WORDS.title_taken('Locker keys') }));
    fireEvent.click(box.getByTestId('message-save-yes'));
    expect((await within(box.getByTestId('message-save-form')).findByRole('alert')).textContent).toBe(GYM_READY_MADE_WORDS.title_taken('Locker keys'));
    const saved = own({ words: 'Lockers are emptied on [day].' });
    // The server sorts a business's own by title: the new one is second.
    orgService.saveReadyMade.mockResolvedValueOnce({ data: gymOwnReadyMadeSavedResponseSchema.parse({ readyMade: { own: [bank, saved], country: 'IN', cardsInApp: false }, saved }) });
    fireEvent.click(box.getByTestId('message-save-yes'));
    expect((await box.findByTestId('message-saved')).textContent).toBe('Saved as “Locker keys”. You\'ll find it under Your ready-made messages, at the top of Ready-made messages.');
    expect(orgService.saveReadyMade.mock.calls[1]).toEqual([GYM, { title: 'Locker keys', kind: 'notice', words: 'Lockers are emptied on [day].' }]);
    const list = await openList(box);
    // Where the line says: in the first group, in the server's order.
    expect(list.getAllByRole('heading')[0]?.textContent).toBe('Your ready-made messages');
    expect(within(list.getByTestId('ready-group-own')).getAllByRole('button', { name: /^(Bank holiday hours|Locker keys)/ }).map((b) => b.querySelector('.c-w6')?.textContent)).toEqual([
      'Bank holiday hours',
      'Locker keys',
    ]);
  });

  it("the words in the box follow their own message: changed to an offer, they go as one; removed, the box asks again", async () => {
    const box = await open(previewOf(), listOf({ own: [own()] }));
    let list = await openList(box);
    fireEvent.click(list.getByTestId(`ready-own-${OWN}`));
    expect(box.getByTestId('message-kind').textContent).toBe("Notice Everyone gets it, however many offers or greetings they've had this week.");
    // Back in the list, Locker keys becomes an offer or greeting, and staff go back without picking it again.
    list = await openList(box);
    const mine = within(list.getByTestId('ready-group-own'));
    fireEvent.click(mine.getByRole('button', { name: 'Change Locker keys' }));
    fireEvent.click(within(mine.getByTestId('ready-change')).getByTestId('kind-news'));
    const changed = own({ kind: 'news' });
    orgService.changeReadyMade.mockResolvedValue({ data: gymOwnReadyMadeSavedResponseSchema.parse({ readyMade: { own: [changed], country: 'IN', cardsInApp: false }, saved: changed }) });
    fireEvent.click(mine.getByTestId('ready-change-save'));
    await mine.findByTestId('ready-said');
    fireEvent.click(box.getByTestId('ready-back'));
    expect(box.getByTestId('message-kind').textContent).toBe('Offer or greeting A member gets at most 3 offers or greetings a week from you, Monday to Sunday.');
    expect(press(box).textContent).toBe('Send to 1 person');
    // Removed: nobody has said what the words in the box are, so the box asks.
    list = await openList(box);
    fireEvent.click(within(list.getByTestId('ready-group-own')).getByRole('button', { name: 'Remove Locker keys' }));
    orgService.removeReadyMade.mockResolvedValue(listOf());
    fireEvent.click(list.getByTestId('ready-remove-yes'));
    await list.findByTestId('ready-said');
    fireEvent.click(box.getByTestId('ready-back'));
    expect(box.queryByTestId('message-kind')).toBeNull();
    expect(box.getByTestId('message-kind-ask')).toBeTruthy();
    expect(press(box).disabled).toBe(true);
  });

  it("a business's own is changed and removed under itself; Remove asks first", async () => {
    const box = await open(previewOf(), listOf({ own: [own()] }));
    const list = await openList(box);
    const mine = within(list.getByTestId('ready-group-own'));
    fireEvent.click(mine.getByRole('button', { name: 'Change Locker keys' }));
    const form = within(mine.getByTestId('ready-change'));
    expect(form.getByText('Does everyone you send it to need to know it on the day?')).toBeTruthy();
    fireEvent.change(form.getByLabelText('Title'), { target: { value: 'Lockers' } });
    fireEvent.click(form.getByTestId('kind-news'));
    const changed = own({ title: 'Lockers', kind: 'news' });
    orgService.changeReadyMade.mockResolvedValue({ data: gymOwnReadyMadeSavedResponseSchema.parse({ readyMade: { own: [changed], country: 'IN', cardsInApp: false }, saved: changed }) });
    fireEvent.click(form.getByTestId('ready-change-save'));
    expect((await mine.findByTestId('ready-said')).textContent).toBe('Changes to “Lockers” saved.');
    expect(orgService.changeReadyMade.mock.calls).toEqual([[GYM, OWN, { title: 'Lockers', kind: 'news', words: own().words }]]);

    fireEvent.click(mine.getByRole('button', { name: 'Remove Lockers' }));
    const ask = within(mine.getByTestId('ready-remove-ask'));
    expect(ask.getByText('Remove “Lockers” from your ready-made messages? Messages you already sent with it stay as they are.')).toBeTruthy();
    fireEvent.click(ask.getByRole('button', { name: 'Keep it' }));
    expect(orgService.removeReadyMade).not.toHaveBeenCalled();
    fireEvent.click(mine.getByRole('button', { name: 'Remove Lockers' }));
    orgService.removeReadyMade.mockResolvedValue(listOf());
    fireEvent.click(mine.getByTestId('ready-remove-yes'));
    expect((await list.findByTestId('ready-said')).textContent).toBe('“Lockers” removed from your ready-made messages.');
    expect(orgService.removeReadyMade.mock.calls).toEqual([[GYM, OWN]]);
    expect(list.queryByTestId(`ready-own-${OWN}`)).toBeNull();
  });
});
