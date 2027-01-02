// THE GYM'S EVENTS IN THE CONSOLE, drawn (ROADMAP 19c-i; spec Part 3 §15.4). Only the
// network is mocked: what staff see is read off the real page.
//
// The worst thing the screen could do: cancel an event staff did not pick, or without the
// box that says what members will see — so the press is checked against the event it was
// made on.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { closureDateLabel } from './hoursView';
import { pickTime } from '../../test-pickers';

const svc = { list: vi.fn(), add: vi.fn(), change: vi.fn(), setCancelled: vi.fn(), people: vi.fn(), removePerson: vi.fn() };
const orgApi = { getMine: vi.fn() };
const prepare = vi.fn();
vi.mock('../../api/eventsApi', () => ({
  staffEventsService: svc,
  eventPosterUrl: ({ gymId, eventId, posterId }) => `http://api.test/v1/orgs/${gymId}/events/${eventId}/poster/${posterId}`,
}));
vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, orgService: orgApi };
});
vi.mock('./gymPagePhotos', () => ({ preparePostPhoto: prepare }));

const Events = (await import('./Events')).default;
const { resetConsoleOrgs } = await import('./consoleOrgs');

const ORG = {
  id: 'g1',
  slug: 'iron-house',
  name: 'Iron House',
  staffRole: 'owner',
  privileges: ['members.read', 'posts.manage'],
  timezone: 'Europe/London',
  clockFormat: '24h',
  orgType: 'gym',
  subscription: { status: 'trialing', trialEndsAt: '2099-01-01T00:00:00.000Z' },
};
const event = (id, name, over = {}) => ({
  id,
  name,
  details: '',
  place: '',
  startsOn: '2026-10-17',
  startMinute: 600,
  endsOn: '2026-10-17',
  endMinute: 780,
  startsAt: '2099-10-17T09:00:00.000Z',
  endsAt: '2099-10-17T12:00:00.000Z',
  places: null,
  cancelled: false,
  poster: null,
  coming: 0,
  waiting: 0,
  ...over,
});
const listOf = (coming = [], over = {}) => ({ gymId: 'g1', gymName: 'Iron House', timezone: 'Europe/London', today: '2026-10-07', coming, past: [], pastTotal: 0, ...over });

const open = (org = ORG) => {
  orgApi.getMine.mockResolvedValue({ data: { orgs: [org], formerOrgs: [] } });
  render(
    <MemoryRouter initialEntries={['/console/iron-house/events']}>
      <Routes>
        <Route path="/console/:orgSlug/events" element={<Events />} />
      </Routes>
    </MemoryRouter>,
  );
};
const cards = () => screen.queryAllByTestId('event');
const cardOf = (name) => cards().find((el) => within(el).queryByRole('heading', { name }) !== null);
const form = () => within(screen.getByTestId('event-form'));
const refusal = (status, message) => Object.assign(new Error(message), { response: { status, data: { error: 'x', message } } });
/** Who is coming and waiting, as the server sends it: ids `c0`, `c1` … and `w0`, `w1` …. */
const peopleOf = (coming, waiting = [], over = {}) => ({
  eventId: 'a',
  places: 40,
  handsOver: true,
  started: false,
  ...over,
  coming: coming.map((name, i) => ({ id: `c${i}`, name, initials: '', at: '2026-10-07T09:00:00.000Z' })),
  comingTotal: coming.length,
  waiting: waiting.map((name, i) => ({ id: `w${i}`, name, initials: '', at: '2026-10-07T09:00:00.000Z' })),
  waitingTotal: waiting.length,
});

/** Pick a date the way a person does: open the calendar under the box named `label`, go
 *  forward a month at a time until the day is there, press it. */
const pickDate = (label, day) => {
  fireEvent.click(form().getByRole('button', { name: label }));
  const dayName = closureDateLabel(day);
  for (let n = 0; n < 24 && screen.queryByRole('button', { name: dayName }) === null; n += 1) {
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
  }
  fireEvent.click(screen.getByRole('button', { name: dayName }));
};
const type = (label, text) => fireEvent.change(form().getByLabelText(label), { target: { value: text } });
const openAdd = async () => {
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Add event' }));
};
const fillOpenDay = () => {
  type('Event name', 'Saturday Open Day');
  pickDate('Starts on', '2026-10-17');
  pickTime('Start time', { hour: '10', minute: '00' }, form());
  pickTime('End time', { hour: '13', minute: '00' }, form());
};

beforeEach(() => {
  resetConsoleOrgs();
  for (const fn of [...Object.values(svc), prepare]) fn.mockReset();
  svc.list.mockResolvedValue(listOf());
  vi.stubGlobal('crypto', { randomUUID: () => 'key-1' });
  prepare.mockImplementation((file) =>
    file.name.endsWith('.pdf') ? Promise.reject(new Error('unreadable')) : Promise.resolve({ key: 'new-1', uploadKey: 'up-1', base64: 'POSTER64', preview: `blob:${file.name}` }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the page', () => {
  it('lists the coming events with when, where and how many places, and marks a cancelled one', async () => {
    svc.list.mockResolvedValue(
      listOf([
        event('a', 'Saturday Open Day', { place: 'Main hall', places: 40, details: 'Bring a friend.', poster: { id: 'p1', width: 800, height: 1000 } }),
        event('b', 'Winter Social', { startsOn: '2026-12-05', endsOn: '2026-12-06', startMinute: 1140, endMinute: 60, cancelled: true }),
      ]),
    );
    open();
    await waitFor(() => expect(cards()).toHaveLength(2));
    expect(svc.list).toHaveBeenCalledWith('g1');
    expect(screen.getByRole('heading', { name: 'Coming events (2)' })).toBeTruthy();
    const first = within(cardOf('Saturday Open Day'));
    expect(first.getByText('Sat 17 Oct · 10:00 – 13:00')).toBeTruthy();
    expect(first.getByText('Main hall')).toBeTruthy();
    expect(first.getByText('40 places')).toBeTruthy();
    expect(first.getByText('Bring a friend.')).toBeTruthy();
    expect(first.getByAltText('Poster for Saturday Open Day').getAttribute('src')).toBe('http://api.test/v1/orgs/g1/events/a/poster/p1');
    expect(first.queryByText('Cancelled')).toBeNull();
    const second = within(cardOf('Winter Social'));
    expect(second.getByText('Sat 5 Dec, 19:00 – Sun 6 Dec, 01:00')).toBeTruthy();
    expect(second.getByText('No limit on places')).toBeTruthy();
    expect(second.getByText('Cancelled')).toBeTruthy();
    expect(second.getByRole('button', { name: 'Un-cancel Winter Social' })).toBeTruthy();
    expect(second.queryByRole('button', { name: 'Cancel Winter Social' })).toBeNull();
  });

  it('says so when nothing is coming, and keeps past events behind a button, unchangeable', async () => {
    svc.list.mockResolvedValue(listOf([], { past: [event('old', 'Summer Fair', { startsAt: '2026-08-01T09:00:00.000Z', endsAt: '2026-08-01T12:00:00.000Z' })], pastTotal: 1 }));
    open();
    expect(await screen.findByText('No events coming up.')).toBeTruthy();
    expect(screen.getByText('An event is a one-off, such as an open day or a workshop. Your members see it in their app and say they are coming.')).toBeTruthy();
    // Its own button opens the form, as the page's does; nothing is sent by it.
    fireEvent.click(screen.getByRole('button', { name: 'Add an event' }));
    expect(form().getByLabelText('Event name').value).toBe('');
    expect(svc.add).not.toHaveBeenCalled();
    fireEvent.click(form().getByRole('button', { name: 'Cancel' }));
    expect(cards()).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Past events (1)' }));
    expect(screen.getByText("Events that have ended. Your members no longer see them, and they can't be changed.")).toBeTruthy();
    const past = within(cardOf('Summer Fair'));
    expect(past.queryByRole('button')).toBeNull();
    // In another year than the gym's today, it says which.
    expect(within(cardOf('Summer Fair')).getByText('Sat 17 Oct · 10:00 – 13:00')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Hide past events' }));
    expect(cards()).toHaveLength(0);
  });

  it('a gym off its plan reads its events and changes nothing', async () => {
    svc.list.mockResolvedValue(listOf([event('a', 'Saturday Open Day')]));
    open({ ...ORG, consoleReadOnly: true });
    await waitFor(() => expect(cards()).toHaveLength(1));
    expect(screen.getByText(/needs a plan before anything here can be changed\. Your members can't see these events until then\./)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add event' })).toBeNull();
    expect(within(cards()[0]).queryByRole('button')).toBeNull();
  });

  it('staff without the tick read the server’s own refusal and no form', async () => {
    svc.list.mockRejectedValue(refusal(403, 'You do not have permission to do that.'));
    open();
    expect(await screen.findByText('You do not have permission to do that.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add event' })).toBeNull();
  });
});

describe('adding an event', () => {
  it('sends the form as filled in, under one key, and says members can see it', async () => {
    await openAdd();
    fillOpenDay();
    // The end day came with the start day.
    expect(form().getByRole('button', { name: 'Ends on' }).textContent).toContain(closureDateLabel('2026-10-17'));
    type('Location (optional)', 'Main hall');
    fireEvent.click(form().getByRole('checkbox', { name: 'No limit' }));
    type('Capacity', '40');
    type(/^Details/, 'Bring a friend.');
    svc.add.mockResolvedValue(event('a', 'Saturday Open Day'));
    svc.list.mockResolvedValue(listOf([event('a', 'Saturday Open Day')]));
    fireEvent.click(form().getByRole('button', { name: 'Add event' }));
    await waitFor(() => expect(svc.add).toHaveBeenCalledTimes(1));
    expect(svc.add).toHaveBeenCalledWith('g1', 'key-1', {
      name: 'Saturday Open Day',
      details: 'Bring a friend.',
      place: 'Main hall',
      startsOn: '2026-10-17',
      startMinute: 600,
      endsOn: '2026-10-17',
      endMinute: 780,
      places: 40,
    });
    expect(await screen.findByText('Event added. Your members can see it now.')).toBeTruthy();
    expect(screen.queryByTestId('event-form')).toBeNull();
    expect(cards()).toHaveLength(1);
  });

  it('says what is missing in a sentence and sends nothing', async () => {
    await openAdd();
    fireEvent.click(form().getByRole('button', { name: 'Add event' }));
    expect(form().getByRole('alert').textContent).toBe('Give the event a name.');
    type('Event name', 'Saturday Open Day');
    expect(form().queryByRole('alert')).toBeNull();
    fireEvent.click(form().getByRole('button', { name: 'Add event' }));
    expect(form().getByRole('alert').textContent).toBe('Pick the day it starts.');
    pickDate('Starts on', '2026-10-17');
    pickTime('Start time', { hour: '10', minute: '00' }, form());
    pickTime('End time', { hour: '09', minute: '00' }, form());
    fireEvent.click(form().getByRole('button', { name: 'Add event' }));
    expect(form().getByRole('alert').textContent).toBe('The end must be after the start.');
    expect(svc.add).not.toHaveBeenCalled();
  });

  it('a refused save keeps the form and its words, and the same key is sent again', async () => {
    await openAdd();
    fillOpenDay();
    svc.add.mockRejectedValueOnce(refusal(400, 'This date and time have already passed. Choose a later end.'));
    fireEvent.click(form().getByRole('button', { name: 'Add event' }));
    expect(await form().findByText('This date and time have already passed. Choose a later end.')).toBeTruthy();
    expect(form().getByLabelText('Event name').value).toBe('Saturday Open Day');
    svc.add.mockResolvedValue(event('a', 'Saturday Open Day'));
    fireEvent.click(form().getByRole('button', { name: 'Add event' }));
    await waitFor(() => expect(svc.add).toHaveBeenCalledTimes(2));
    expect(svc.add.mock.calls.map((c) => c[1])).toEqual(['key-1', 'key-1']);
  });

  it('a poster is shown before it is sent; a file that is no picture is said and not sent', async () => {
    await openAdd();
    fillOpenDay();
    const picker = form().getByLabelText('Choose a poster');
    fireEvent.change(picker, { target: { files: [new File(['x'], 'flyer.pdf')] } });
    expect(await form().findByText("This file isn't a picture we can read. Choose a JPEG, PNG or WebP.")).toBeTruthy();
    expect(form().queryByAltText("The event's poster")).toBeNull();
    fireEvent.change(picker, { target: { files: [new File(['x'], 'poster.jpg')] } });
    await waitFor(() => expect(form().getByAltText("The event's poster").getAttribute('src')).toBe('blob:poster.jpg'));
    expect(form().queryByRole('alert')).toBeNull();
    expect(form().getByRole('button', { name: 'Change poster' })).toBeTruthy();
    svc.add.mockResolvedValue(event('a', 'Saturday Open Day'));
    fireEvent.click(form().getByRole('button', { name: 'Add event' }));
    await waitFor(() => expect(svc.add).toHaveBeenCalledTimes(1));
    expect(svc.add.mock.calls[0][2].poster).toBe('POSTER64');
  });

  it('a press the server already kept, then changed and pressed again, is saved as the form now reads', async () => {
    await openAdd();
    fillOpenDay();
    // The first press was kept and its reply lost.
    svc.add.mockRejectedValueOnce(Object.assign(new Error('Network Error'), { request: {} }));
    fireEvent.click(form().getByRole('button', { name: 'Add event' }));
    expect(await form().findByRole('alert')).toBeTruthy();
    type('Event name', 'Sunday Open Day');
    // Under the same key the server answers with the event it kept the first time.
    svc.add.mockResolvedValue(event('a', 'Saturday Open Day'));
    svc.change.mockResolvedValue(event('a', 'Sunday Open Day'));
    fireEvent.click(form().getByRole('button', { name: 'Add event' }));
    await waitFor(() => expect(svc.change).toHaveBeenCalledTimes(1));
    expect(svc.change.mock.calls[0].slice(0, 2)).toEqual(['g1', 'a']);
    expect(svc.change.mock.calls[0][2]).toMatchObject({ name: 'Sunday Open Day', startMinute: 600, endMinute: 780 });
    expect(await screen.findByText('Event added. Your members can see it now.')).toBeTruthy();
  });

  it('after a lost reply, a poster picked instead is sent as a change even with the words the same', async () => {
    await openAdd();
    fillOpenDay();
    const picker = form().getByLabelText('Choose a poster');
    fireEvent.change(picker, { target: { files: [new File(['x'], 'first.jpg')] } });
    await waitFor(() => expect(form().getByAltText("The event's poster")).toBeTruthy());
    svc.add.mockRejectedValueOnce(Object.assign(new Error('Network Error'), { request: {} }));
    fireEvent.click(form().getByRole('button', { name: 'Add event' }));
    expect(await form().findByRole('alert')).toBeTruthy();
    fireEvent.change(picker, { target: { files: [new File(['x'], 'second.jpg')] } });
    await waitFor(() => expect(form().getByAltText("The event's poster").getAttribute('src')).toBe('blob:second.jpg'));
    // The server kept the first press: it answers with that event, the same words.
    const kept = event('a', 'Saturday Open Day', { poster: { id: 'p1', width: 800, height: 1000 } });
    svc.add.mockResolvedValue(kept);
    svc.change.mockResolvedValue(kept);
    fireEvent.click(form().getByRole('button', { name: 'Add event' }));
    await waitFor(() => expect(svc.change).toHaveBeenCalledTimes(1));
    expect(svc.change.mock.calls[0].slice(0, 2)).toEqual(['g1', 'a']);
    expect(svc.change.mock.calls[0][2].poster).toBe('POSTER64');
  });

  it('a first press that goes through is one request, poster or not', async () => {
    await openAdd();
    fillOpenDay();
    fireEvent.change(form().getByLabelText('Choose a poster'), { target: { files: [new File(['x'], 'first.jpg')] } });
    await waitFor(() => expect(form().getByAltText("The event's poster")).toBeTruthy());
    svc.add.mockResolvedValue(event('a', 'Saturday Open Day', { poster: { id: 'p1', width: 800, height: 1000 } }));
    fireEvent.click(form().getByRole('button', { name: 'Add event' }));
    expect(await screen.findByText('Event added. Your members can see it now.')).toBeTruthy();
    expect(svc.change).not.toHaveBeenCalled();
  });

  it('Cancel sends nothing', async () => {
    await openAdd();
    fillOpenDay();
    fireEvent.click(form().getByRole('button', { name: 'Cancel' }));
    // What was typed is asked about first, at the panel's foot.
    fireEvent.click(form().getByRole('button', { name: 'Close without saving' }));
    expect(screen.queryByTestId('event-form')).toBeNull();
    expect(svc.add).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Add event' })).toBeTruthy();
  });
});

describe('changing an event', () => {
  const two = () => [event('a', 'Saturday Open Day', { places: 40, poster: { id: 'p1', width: 800, height: 1000 } }), event('b', 'Winter Social', { startsOn: '2026-12-05', endsOn: '2026-12-05' })];

  it('Edit opens that event filled in, and an untouched poster is left alone', async () => {
    svc.list.mockResolvedValue(listOf(two()));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Saturday Open Day' }));
    expect(form().getByRole('heading', { name: 'Edit event' })).toBeTruthy();
    expect(form().getByText('Saturday Open Day')).toBeTruthy();
    expect(form().getByLabelText('Event name').value).toBe('Saturday Open Day');
    expect(form().getByLabelText('Capacity').value).toBe('40');
    expect(form().getByLabelText('Start time').value).toBe('10:00');
    expect(form().getByAltText("The event's poster").getAttribute('src')).toBe('http://api.test/v1/orgs/g1/events/a/poster/p1');
    // The other event stays a card behind the panel, which is the one box open.
    expect(cardOf('Winter Social')).toBeTruthy();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    type('Event name', 'Sunday Open Day');
    svc.change.mockResolvedValue(event('a', 'Sunday Open Day'));
    fireEvent.click(form().getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(svc.change).toHaveBeenCalledTimes(1));
    const [gymId, eventId, fields] = svc.change.mock.calls[0];
    expect([gymId, eventId]).toEqual(['g1', 'a']);
    expect(fields).toMatchObject({ name: 'Sunday Open Day', startMinute: 600, endMinute: 780, places: 40 });
    expect('poster' in fields).toBe(false);
    expect(await screen.findByText('Changes saved. Your members see them now.')).toBeTruthy();
  });

  it('cancelling another event leaves an open Edit form and what was typed in it', async () => {
    svc.list.mockResolvedValue(listOf(two()));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Saturday Open Day' }));
    type('Event name', 'Half typed');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel Winter Social' }));
    svc.setCancelled.mockResolvedValue(event('b', 'Winter Social', { cancelled: true }));
    // The list is read again and every event in it is a new object.
    svc.list.mockResolvedValue(listOf([two()[0], event('b', 'Winter Social', { startsOn: '2026-12-05', endsOn: '2026-12-05', cancelled: true })]));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel event' }));
    expect(await screen.findByText('Event cancelled. Your members see it marked Cancelled.')).toBeTruthy();
    expect(form().getByLabelText('Event name').value).toBe('Half typed');
    // Closed, Add event is offered again; what was typed is asked about first.
    fireEvent.click(form().getByRole('button', { name: 'Cancel' }));
    fireEvent.click(form().getByRole('button', { name: 'Close without saving' }));
    expect(screen.getByRole('button', { name: 'Add event' })).toBeTruthy();
  });

  it('an event that ended while its form was open takes the form with it, and Add event comes back', async () => {
    svc.list.mockResolvedValue(listOf(two()));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Saturday Open Day' }));
    svc.list.mockResolvedValue(listOf([two()[1]], { past: [two()[0]], pastTotal: 1 }));
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(screen.queryByTestId('event-form')).toBeNull());
    expect(screen.getByRole('button', { name: 'Add event' })).toBeTruthy();
  });

  it('a past event’s poster can be taken off, behind a box, and nothing else of it', async () => {
    const old = event('old', 'Summer Fair', { startsAt: '2026-08-01T09:00:00.000Z', endsAt: '2026-08-01T12:00:00.000Z', startsOn: '2026-08-01', endsOn: '2026-08-01', poster: { id: 'p9', width: 800, height: 1000 } });
    svc.list.mockResolvedValue(listOf([], { past: [old, event('bare', 'Spring Fair', { startsAt: '2026-04-01T09:00:00.000Z', endsAt: '2026-04-01T12:00:00.000Z' })], pastTotal: 2 }));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Past events (2)' }));
    // Only the one with a poster offers it, and neither offers Edit or Cancel.
    expect(within(cardOf('Spring Fair')).queryByRole('button')).toBeNull();
    expect(within(cardOf('Summer Fair')).getAllByRole('button')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Remove the poster from Summer Fair' }));
    const box = within(screen.getByRole('group', { name: 'Remove the poster from Summer Fair?' }));
    expect(box.getByText("The picture is deleted and can't be brought back. The rest of the event stays as it is.")).toBeTruthy();
    expect(svc.change).not.toHaveBeenCalled();
    svc.change.mockResolvedValue({ ...old, poster: null });
    svc.list.mockResolvedValue(listOf([], { past: [{ ...old, poster: null }], pastTotal: 1 }));
    fireEvent.click(box.getByRole('button', { name: 'Remove poster' }));
    await waitFor(() => expect(svc.change).toHaveBeenCalledTimes(1));
    expect(svc.change.mock.calls[0].slice(0, 2)).toEqual(['g1', 'old']);
    expect(svc.change.mock.calls[0][2]).toMatchObject({ name: 'Summer Fair', poster: null });
    expect(await screen.findByText('Poster removed.')).toBeTruthy();
  });

  it('Remove poster takes it off on Save, not before', async () => {
    svc.list.mockResolvedValue(listOf(two()));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Saturday Open Day' }));
    fireEvent.click(form().getByRole('button', { name: 'Remove poster' }));
    expect(form().queryByAltText("The event's poster")).toBeNull();
    expect(svc.change).not.toHaveBeenCalled();
    svc.change.mockResolvedValue(event('a', 'Saturday Open Day'));
    fireEvent.click(form().getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(svc.change).toHaveBeenCalledTimes(1));
    expect(svc.change.mock.calls[0][2].poster).toBeNull();
  });

  it('Cancel event asks first, names what members will see, and cancels the event it was pressed on', async () => {
    svc.list.mockResolvedValue(listOf(two()));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel Winter Social' }));
    const box = within(screen.getByRole('group', { name: 'Cancel Winter Social?' }));
    expect(box.getByText('Your members still see it on their Events list, marked Cancelled, until Sat 5 Dec.')).toBeTruthy();
    expect(box.getByText('Nobody is emailed. You can un-cancel it until then.')).toBeTruthy();
    expect(svc.setCancelled).not.toHaveBeenCalled();
    // Keep it: nothing is sent and the buttons come back.
    fireEvent.click(box.getByRole('button', { name: 'Keep it' }));
    expect(screen.queryByRole('group', { name: 'Cancel Winter Social?' })).toBeNull();
    expect(svc.setCancelled).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel Winter Social' }));
    svc.setCancelled.mockResolvedValue(event('b', 'Winter Social', { cancelled: true }));
    svc.list.mockResolvedValue(listOf([two()[0], event('b', 'Winter Social', { cancelled: true })]));
    fireEvent.click(within(screen.getByRole('group', { name: 'Cancel Winter Social?' })).getByRole('button', { name: 'Cancel event' }));
    await waitFor(() => expect(svc.setCancelled).toHaveBeenCalledTimes(1));
    expect(svc.setCancelled).toHaveBeenCalledWith('g1', 'b', true);
    expect(await screen.findByText('Event cancelled. Your members see it marked Cancelled.')).toBeTruthy();
    expect(within(cardOf('Winter Social')).getByText('Cancelled')).toBeTruthy();
    expect(within(cardOf('Saturday Open Day')).queryByText('Cancelled')).toBeNull();

    // Un-cancel needs no box: it takes nothing away.
    svc.setCancelled.mockResolvedValue(event('b', 'Winter Social'));
    fireEvent.click(screen.getByRole('button', { name: 'Un-cancel Winter Social' }));
    await waitFor(() => expect(svc.setCancelled).toHaveBeenCalledTimes(2));
    expect(svc.setCancelled.mock.calls[1]).toEqual(['g1', 'b', false]);
  });

  it('an event people are coming to: the cancel box names them, and the form says the fewest places', async () => {
    const busy = event('a', 'Saturday Open Day', { places: 40, coming: 4, waiting: 1 });
    svc.list.mockResolvedValue(listOf([busy]));
    svc.people.mockResolvedValue(peopleOf(['Ann Smith', 'Bea Jones', 'Cal Brown', 'Dee Hall'], ['Eve Wait']));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel Saturday Open Day' }));
    const box = within(screen.getByRole('group', { name: 'Cancel Saturday Open Day?' }));
    expect(await box.findByText("4 people said they're coming: Ann Smith, Bea Jones, Cal Brown and 1 more.")).toBeTruthy();
    expect(box.getByText('1 person is on the waitlist.')).toBeTruthy();
    expect(box.getByText("The app doesn't tell them yet, so let them know yourself. They keep their places if you un-cancel.")).toBeTruthy();
    expect(svc.people).toHaveBeenCalledWith('g1', 'a');
    fireEvent.click(box.getByRole('button', { name: 'Keep it' }));

    fireEvent.click(screen.getByRole('button', { name: 'Edit Saturday Open Day' }));
    expect(form().getByText("4 people are coming, so places can't be fewer than 4.")).toBeTruthy();
    expect(form().getByText("People have said they're coming. The app doesn't tell them about changes yet, so let them know yourself.")).toBeTruthy();
    // The server's own refusal of fewer places is what the form says.
    fireEvent.change(form().getByLabelText('Capacity'), { target: { value: '3' } });
    svc.change.mockRejectedValue(refusal(409, "4 people are coming, so the places can't be fewer than 4."));
    fireEvent.click(form().getByRole('button', { name: 'Save changes' }));
    expect(await form().findByText("4 people are coming, so the places can't be fewer than 4.")).toBeTruthy();
    expect(svc.change.mock.calls[0][2].places).toBe(3);
  });

  it('an event that ended meanwhile is said, and the list is read again', async () => {
    svc.list.mockResolvedValue(listOf(two()));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel Winter Social' }));
    svc.setCancelled.mockRejectedValue(refusal(409, "This event has ended, so it can't be changed."));
    svc.list.mockResolvedValue(listOf([two()[0]]));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel event' }));
    expect(await screen.findByText("This event has ended, so it can't be changed.")).toBeTruthy();
    await waitFor(() => expect(cards()).toHaveLength(1));
  });
});

describe('who is coming', () => {
  const busy = () => event('a', 'Saturday Open Day', { places: 40, coming: 2, waiting: 1 });

  it('the card counts them, and the list behind its button names who is coming and who is waiting', async () => {
    svc.list.mockResolvedValue(listOf([busy(), event('b', 'Winter Social')]));
    svc.people.mockResolvedValue(peopleOf(['Ann Smith', null], ['Cal Brown']));
    open();
    await waitFor(() => expect(cards()).toHaveLength(2));
    const card = () => within(cardOf('Saturday Open Day'));
    expect(card().getByText('40 places · 2 coming · 1 on the waitlist')).toBeTruthy();
    // An event nobody is down for says nothing of people and offers no list.
    expect(within(cardOf('Winter Social')).getByText('No limit on places')).toBeTruthy();
    expect(within(cardOf('Winter Social')).queryByRole('button', { name: /who's coming/ })).toBeNull();
    expect(svc.people).not.toHaveBeenCalled();

    fireEvent.click(card().getByRole('button', { name: "View who's coming to Saturday Open Day" }));
    const coming = within(await card().findByRole('region', { name: 'Coming (2 of 40)' }));
    expect(coming.getByText('Ann Smith')).toBeTruthy();
    // Somebody with no name yet is still a row.
    expect(coming.getByText('No name yet')).toBeTruthy();
    expect(within(card().getByRole('region', { name: 'Waitlist (1), first in line first' })).getByText('Cal Brown')).toBeTruthy();
    expect(svc.people).toHaveBeenCalledWith('g1', 'a');
    fireEvent.click(card().getByRole('button', { name: "Hide who's coming to Saturday Open Day" }));
    expect(card().queryByText('Ann Smith')).toBeNull();
  });

  it('Remove asks first, names the person, and takes off the one it was pressed on', async () => {
    svc.list.mockResolvedValue(listOf([busy()]));
    svc.people.mockResolvedValue(peopleOf(['Ann Smith', 'Bea Jones'], ['Cal Brown']));
    open();
    await waitFor(() => expect(cards()).toHaveLength(1));
    const card = () => within(cardOf('Saturday Open Day'));
    fireEvent.click(card().getByRole('button', { name: "View who's coming to Saturday Open Day" }));
    fireEvent.click(await card().findByRole('button', { name: 'Remove Bea Jones from Saturday Open Day' }));
    const box = within(card().getByRole('group', { name: 'Remove Bea Jones from Saturday Open Day?' }));
    expect(box.getByText('Their place goes to Cal Brown, first on the waitlist.')).toBeTruthy();
    expect(box.getByText("The app doesn't tell them yet, so let them know yourself. They can say they're coming again.")).toBeTruthy();
    // Keep them: nothing is sent.
    fireEvent.click(box.getByRole('button', { name: 'Keep them' }));
    expect(svc.removePerson).not.toHaveBeenCalled();

    fireEvent.click(card().getByRole('button', { name: 'Remove Bea Jones from Saturday Open Day' }));
    svc.removePerson.mockResolvedValue(peopleOf(['Ann Smith', 'Cal Brown']));
    svc.list.mockResolvedValue(listOf([event('a', 'Saturday Open Day', { places: 40, coming: 2, waiting: 0 })]));
    fireEvent.click(within(card().getByRole('group', { name: 'Remove Bea Jones from Saturday Open Day?' })).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(svc.removePerson).toHaveBeenCalledTimes(1));
    expect(svc.removePerson).toHaveBeenCalledWith('g1', 'a', 'c1');
    // The list is as the server answered, and the card's numbers are read again.
    await waitFor(() => expect(card().queryByText('Bea Jones')).toBeNull());
    expect(card().getByText('Cal Brown')).toBeTruthy();
    expect(await card().findByText('40 places · 2 coming')).toBeTruthy();
  });

  it('close to the event the Remove box promises nobody a place', async () => {
    svc.list.mockResolvedValue(listOf([busy()]));
    svc.people.mockResolvedValue(peopleOf(['Ann Smith', 'Bea Jones'], ['Cal Brown'], { handsOver: false }));
    open();
    await waitFor(() => expect(cards()).toHaveLength(1));
    const card = () => within(cardOf('Saturday Open Day'));
    fireEvent.click(card().getByRole('button', { name: "View who's coming to Saturday Open Day" }));
    fireEvent.click(await card().findByRole('button', { name: 'Remove Ann Smith from Saturday Open Day' }));
    const box = within(card().getByRole('group', { name: 'Remove Ann Smith from Saturday Open Day?' }));
    expect(box.getByText('Their place is free for the first person to take it. This close to the event, nobody on the waitlist is moved in automatically.')).toBeTruthy();
    expect(box.queryByText(/goes to/)).toBeNull();
    fireEvent.click(box.getByRole('button', { name: 'Keep them' }));
    // Somebody waiting: the box says nobody else moves.
    fireEvent.click(card().getByRole('button', { name: 'Remove Cal Brown from Saturday Open Day' }));
    expect(within(card().getByRole('group', { name: 'Remove Cal Brown from Saturday Open Day?' })).getByText('They leave the waitlist. Nobody else moves.')).toBeTruthy();
  });

  it('a removal the server refuses is said, and the list is read again', async () => {
    svc.list.mockResolvedValue(listOf([busy()]));
    svc.people.mockResolvedValue(peopleOf(['Ann Smith', 'Bea Jones'], ['Cal Brown']));
    open();
    await waitFor(() => expect(cards()).toHaveLength(1));
    const card = () => within(cardOf('Saturday Open Day'));
    fireEvent.click(card().getByRole('button', { name: "View who's coming to Saturday Open Day" }));
    fireEvent.click(await card().findByRole('button', { name: 'Remove Ann Smith from Saturday Open Day' }));
    svc.removePerson.mockRejectedValue(refusal(404, "This person isn't down for this event any more."));
    svc.people.mockResolvedValue(peopleOf(['Bea Jones'], ['Cal Brown']));
    fireEvent.click(card().getByRole('button', { name: 'Remove' }));
    expect(await card().findByText("This person isn't down for this event any more.")).toBeTruthy();
    await waitFor(() => expect(card().queryByText('Ann Smith')).toBeNull());
  });

  it('a past event, and a gym off its plan, read the names and remove nobody', async () => {
    const ended = event('p', 'Summer Fair', { startsAt: '2020-01-01T09:00:00.000Z', endsAt: '2020-01-01T12:00:00.000Z', places: 40, coming: 2, waiting: 0 });
    svc.list.mockResolvedValue(listOf([], { past: [ended], pastTotal: 1 }));
    svc.people.mockResolvedValue(peopleOf(['Ann Smith', 'Bea Jones']));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Past events (1)' }));
    const card = () => within(cardOf('Summer Fair'));
    expect(card().getByText('40 places · 2 people said they were coming')).toBeTruthy();
    fireEvent.click(card().getByRole('button', { name: "View who's coming to Summer Fair" }));
    expect(await card().findByText('Ann Smith')).toBeTruthy();
    expect(card().queryByRole('button', { name: /^Remove Ann Smith/ })).toBeNull();
  });
});

describe('V9a, the worst thing: a box opened on one event or person acts on that one only', () => {
  it('Cancel event on the second event asks on that card and cancels that event', async () => {
    svc.list.mockResolvedValue(listOf([event('a', 'Saturday Open Day'), event('b', 'Winter Social')]));
    svc.setCancelled.mockResolvedValue(event('b', 'Winter Social', { cancelled: true }));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel Winter Social' }));
    const asked = within(cardOf('Winter Social')).getByRole('group', { name: 'Cancel Winter Social?' });
    expect(within(cardOf('Saturday Open Day')).queryByRole('group')).toBeNull();
    fireEvent.click(within(asked).getByRole('button', { name: 'Cancel event' }));
    await waitFor(() => expect(svc.setCancelled.mock.calls).toEqual([['g1', 'b', true]]));
    // Said on the card that was pressed.
    expect((await within(cardOf('Winter Social')).findByTestId('said-here')).textContent).toBe('Event cancelled. Your members see it marked Cancelled.');
  });

  it('Remove on the ninth person asks under that person and takes that one off', async () => {
    const names = Array.from({ length: 10 }, (_, i) => `Person ${i}`);
    svc.list.mockResolvedValue(listOf([event('a', 'Saturday Open Day', { places: 40, coming: 10 })]));
    svc.people.mockResolvedValue(peopleOf(names));
    svc.removePerson.mockResolvedValue(peopleOf(names.filter((n) => n !== 'Person 8')));
    open();
    fireEvent.click(await screen.findByRole('button', { name: "View who's coming to Saturday Open Day" }));
    const rows = await screen.findAllByTestId('event-person');
    fireEvent.click(within(rows[8]).getByRole('button', { name: 'Remove Person 8 from Saturday Open Day' }));
    // Asked right under that person's row, across the list.
    const asked = within(screen.getAllByTestId('event-person')[8].nextElementSibling).getByRole('group', { name: 'Remove Person 8 from Saturday Open Day?' });
    fireEvent.click(within(asked).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(svc.removePerson.mock.calls).toEqual([['g1', 'a', 'c8']]));
    expect((await screen.findByTestId('said-here')).textContent).toBe('Person 8 is no longer coming.');
  });
});

describe('V9a, a busy day never stretches the page', () => {
  it('a thousand coming and a thousand waiting: side by side each scrolls in its box, one under the other the first eight show, and the cap is said', async () => {
    const coming = Array.from({ length: 1000 }, (_, i) => `Coming ${i}`);
    const waiting = Array.from({ length: 1000 }, (_, i) => `Waiting ${i}`);
    svc.list.mockResolvedValue(listOf([event('a', 'Saturday Open Day', { places: 1200, coming: 1200, waiting: 1300 })]));
    svc.people.mockResolvedValue({ ...peopleOf(coming, waiting, { places: 1200 }), comingTotal: 1200, waitingTotal: 1300 });
    open();
    fireEvent.click(await screen.findByRole('button', { name: "View who's coming to Saturday Open Day" }));
    const box = await screen.findByTestId('event-people');
    await waitFor(() => expect(within(box).getAllByTestId('event-person')).toHaveLength(2000));
    expect(box.className).toContain('c-ev-people-two');
    for (const [title, line] of [
      ['Coming (1,200 of 1,200)', "Showing 1,000 of 1,200. The others can't be listed here yet."],
      ['Waitlist (1,300), first in line first', "Showing 1,000 of 1,300. The others can't be listed here yet."],
    ]) {
      const list = within(within(box).getByRole('region', { name: title }));
      expect(list.getByText(line)).toBeTruthy();
      const rows = list.getAllByTestId('event-person');
      expect(rows[0].parentElement.className).toContain('c-ev-many');
      expect(rows.slice(0, 8).some((r) => r.className.includes('c-ev-later'))).toBe(false);
      expect(rows.slice(8).every((r) => r.className.includes('c-ev-later'))).toBe(true);
      fireEvent.click(list.getByRole('button', { name: 'View all 1,000' }));
      expect(list.getAllByTestId('event-person').some((r) => r.className.includes('c-ev-later'))).toBe(false);
      fireEvent.click(list.getByRole('button', { name: 'View fewer' }));
      expect(list.getAllByTestId('event-person').filter((r) => r.className.includes('c-ev-later'))).toHaveLength(992);
    }
  });

  it('a hundred coming events show ten until View all, and past events say how many are not shown', async () => {
    const hundred = Array.from({ length: 100 }, (_, i) => event(`e${i}`, `Event ${i}`));
    const past = Array.from({ length: 50 }, (_, i) => event(`p${i}`, `Past ${i}`, { startsOn: '2026-09-01', endsOn: '2026-09-01' }));
    svc.list.mockResolvedValue(listOf(hundred, { past, pastTotal: 120 }));
    open();
    await waitFor(() => expect(cards()).toHaveLength(10));
    fireEvent.click(screen.getByRole('button', { name: 'View all 100 coming events' }));
    expect(cards()).toHaveLength(100);
    fireEvent.click(screen.getByRole('button', { name: 'Past events (the newest 50 of 120)' }));
    expect(screen.getByText("Showing the newest 50 of 120. Older events can't be shown here yet.")).toBeTruthy();
    expect(cards()).toHaveLength(110);
    fireEvent.click(screen.getByRole('button', { name: 'View fewer' }));
    expect(cards()).toHaveLength(20);
  });
});

describe('V9a round one: a Remove question about a person the list has moved', () => {
  const open3 = () => {
    svc.list.mockResolvedValue(listOf([event('a', 'Saturday Open Day', { places: 2, coming: 2, waiting: 1 })]));
    svc.people.mockResolvedValue(peopleOf(['Ann Smith', 'Bea Jones'], ['Cal Brown']));
    open();
  };

  it('a waitlisted person removed leaves the waitlist, numbered first in line, and the page says so', async () => {
    open3();
    fireEvent.click(await screen.findByRole('button', { name: "View who's coming to Saturday Open Day" }));
    const waitlist = within(await screen.findByRole('region', { name: 'Waitlist (1), first in line first' }));
    expect(waitlist.getByTestId('event-person').textContent).toMatch(/^1Cal Brown/);
    svc.removePerson.mockResolvedValue(peopleOf(['Ann Smith', 'Bea Jones']));
    fireEvent.click(waitlist.getByRole('button', { name: 'Remove Cal Brown from Saturday Open Day' }));
    const asked = screen.getByRole('group', { name: 'Remove Cal Brown from Saturday Open Day?' });
    expect(within(asked).getByText('They leave the waitlist. Nobody else moves.')).toBeTruthy();
    fireEvent.click(within(asked).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(svc.removePerson.mock.calls).toEqual([['g1', 'a', 'w0']]));
    expect((await screen.findByTestId('said-here')).textContent).toBe('Cal Brown left the waitlist.');
  });

  it('moved from the waitlist to Coming while asked: the question closes, the page says why, and every Remove is back', async () => {
    open3();
    fireEvent.click(await screen.findByRole('button', { name: "View who's coming to Saturday Open Day" }));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Cal Brown from Saturday Open Day' }));
    expect(screen.getByRole('group', { name: 'Remove Cal Brown from Saturday Open Day?' })).toBeTruthy();
    // Bea cancelled in the app; Cal kept his place's id and is coming now.
    svc.list.mockResolvedValue(listOf([event('a', 'Saturday Open Day', { places: 2, coming: 2, waiting: 0 })]));
    svc.people.mockResolvedValue({
      ...peopleOf(['Ann Smith']),
      coming: [
        { id: 'c0', name: 'Ann Smith', initials: '', at: '2026-10-07T09:00:00.000Z' },
        { id: 'w0', name: 'Cal Brown', initials: '', at: '2026-10-07T09:00:00.000Z' },
      ],
      comingTotal: 2,
    });
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Remove Cal Brown from Saturday Open Day?' })).toBeNull());
    expect((await screen.findByTestId('said-here')).textContent).toBe('Cal Brown moved from the waitlist to Coming, so nothing was removed.');
    expect(screen.getByRole('button', { name: 'Remove Ann Smith from Saturday Open Day' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Remove Cal Brown from Saturday Open Day' })).toBeTruthy();
    expect(svc.removePerson).not.toHaveBeenCalled();
  });

  it('gone from both lists while asked: the question closes, the page says so, and every Remove is back', async () => {
    open3();
    fireEvent.click(await screen.findByRole('button', { name: "View who's coming to Saturday Open Day" }));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Bea Jones from Saturday Open Day' }));
    svc.list.mockResolvedValue(listOf([event('a', 'Saturday Open Day', { places: 2, coming: 1, waiting: 1 })]));
    svc.people.mockResolvedValue(peopleOf(['Ann Smith'], ['Cal Brown']));
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Remove Bea Jones from Saturday Open Day?' })).toBeNull());
    expect((await screen.findByTestId('said-here')).textContent).toBe('Bea Jones is no longer on this list, so nothing was removed.');
    expect(screen.getByRole('button', { name: 'Remove Ann Smith from Saturday Open Day' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Remove Cal Brown from Saturday Open Day' })).toBeTruthy();
  });
});
