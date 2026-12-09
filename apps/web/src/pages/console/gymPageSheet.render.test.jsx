// The gym page's panel in the console, and what Leads shows of the form (ROADMAP 20c-iv-a).
//
// THE WORST THING THIS SCREEN COULD DO: switch a gym's page on, or change it, without the
// owner meaning to — or let staff who may not change it believe they have. So the first
// tests: nothing is saved until Save, Save sends exactly what is on screen, and a manager
// sees the page with nothing to change.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { leadSchema } from '@app/shared';
import { PUBLIC_PAGE_BACKGROUND } from '../gymPublicView';

const api = {
  getGymPage: vi.fn(),
  setGymPage: vi.fn(),
  getLead: vi.fn(),
  getLeadEnquiries: vi.fn(),
  addGymPagePhoto: vi.fn(),
  removeGymPagePhoto: vi.fn(),
  orderGymPagePhotos: vi.fn(),
  setGymPageLogo: vi.fn(),
  removeGymPageLogo: vi.fn(),
  getHours: vi.fn(),
};
vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, orgService: api };
});
// The browser's drawing is its own test (gymPagePhotos.test.js); here a picked file is ready at once.
vi.mock('./gymPagePhotos', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    preparePagePhoto: vi.fn((file) =>
      file.name.endsWith('.heic') ? Promise.reject(new Error('unreadable')) : Promise.resolve({ key: `new-${file.name}`, uploadKey: `key-${file.name}`, base64: `b64-${file.name}`, preview: `blob:${file.name}` }),
    ),
  };
});

// A picked logo is ready at once (its trimming and shrinking: gymPageLogo.test.js); "tiny.png" is a small one.
vi.mock('./gymPageLogo', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    prepareLogo: vi.fn((file) =>
      file.name.startsWith('broken')
        ? Promise.reject(new Error('unreadable'))
        : Promise.resolve({ base64: `b64-${file.name}`, preview: `blob:${file.name}`, width: file.name === 'tiny.png' ? 160 : 1200, height: file.name === 'tiny.png' ? 40 : 300 }),
    ),
  };
});

const GymPageSheet = (await import('./GymPageSheet')).default;
const LeadSheet = (await import('./LeadSheet')).default;

const GYM = '11111111-1111-4111-8111-111111111111';
const WORDS = { it: 'gym', people: 'members', person: 'member', peopleCap: 'Members' };
const PAGE = { shown: false, about: '', facilities: [], ownFacilities: [], photos: [], slug: 'canal-street-gym', mayChange: true };

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
});
afterEach(() => cleanup());

const drawSheet = (props = {}) =>
  render(
    <MemoryRouter>
      <GymPageSheet gymId={GYM} gym={{ name: 'Canal Street Gym' }} words={WORDS} readOnly={false} onClose={() => undefined} {...props} />
    </MemoryRouter>,
  );
const tick = (name) => screen.getByRole('checkbox', { name });
const addOwn = (text) => {
  fireEvent.change(screen.getByLabelText('Add a facility'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
};

describe('the worst thing: a page switched on or changed by mistake', () => {
  it('nothing is saved until Save, and Save sends exactly what is on screen', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    api.setGymPage.mockImplementation((_gym, body) => Promise.resolve({ data: { page: { ...PAGE, ...body } } }));
    drawSheet();
    await screen.findByRole('checkbox', { name: 'Show my page' });
    expect(screen.getByRole('button', { name: 'Save' }).disabled).toBe(true);

    fireEvent.click(tick('Show my page'));
    fireEvent.click(tick('Showers'));
    fireEvent.click(tick('Free weights'));
    fireEvent.change(screen.getByLabelText('About us'), { target: { value: '  Open late.  ' } });
    addOwn('Boxing ring');
    expect(api.setGymPage).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('Saved. Your page is on.');
    expect(api.setGymPage).toHaveBeenCalledTimes(1);
    expect(api.setGymPage).toHaveBeenCalledWith(GYM, {
      shown: true,
      about: 'Open late.',
      facilities: ['free_weights', 'showers'],
      ownFacilities: ['Boxing ring'],
    });
  });

  it('Cancel puts back what was saved, and closing with changes asks first', async () => {
    const onClose = vi.fn();
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    drawSheet({ onClose });
    await screen.findByRole('checkbox', { name: 'Show my page' });
    fireEvent.click(tick('Show my page'));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(tick('Show my page').getAttribute('aria-checked')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(api.setGymPage).not.toHaveBeenCalled();
  });

  it('the opening hours it shows have a button to where they are set, which asks first once the page has changes not saved (23d)', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    drawSheet({ gym: { name: 'Canal Street Gym', slug: 'canal-street', privileges: ['org.manage', 'members.confirm'] } });
    expect(await screen.findByText("Your page also shows your opening hours, and on a day you close, that day's closure note.")).toBeTruthy();
    const link = screen.getByRole('link', { name: 'Change opening hours' });
    expect(link.getAttribute('href')).toBe('/console/canal-street/settings#opening-hours');
    expect(link.getAttribute('target')).toBeNull();
    // With a change to the page not saved, the press asks before it leaves.
    fireEvent.click(tick('Show my page'));
    expect(screen.queryByRole('link', { name: 'Change opening hours' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Change opening hours' }));
    expect(screen.getByText("You'll leave this page, and what you typed here won't be saved.")).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Leave this page' }).getAttribute('href')).toBe('/console/canal-street/settings#opening-hours');
    fireEvent.click(screen.getByRole('button', { name: 'Stay here' }));
    expect(screen.queryByRole('link', { name: 'Leave this page' })).toBeNull();
    expect(api.setGymPage).not.toHaveBeenCalled();
  });

  it('somebody who cannot change the opening hours has no button to them', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    drawSheet({ gym: { name: 'Canal Street Gym', slug: 'canal-street', privileges: ['members.confirm', 'members.manage'] } });
    expect(await screen.findByText(/Your page also shows your opening hours/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: /opening hours/ })).toBeNull();
  });

  it('a manager sees the page and its link, and nothing to change', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, shown: true, facilities: ['showers'], mayChange: false } } });
    drawSheet();
    await screen.findByText('Only the owner can change this page. You can copy its link.');
    expect(tick('Show my page').disabled).toBe(true);
    expect(tick('Showers').disabled).toBe(true);
    expect(screen.getByLabelText('About us').disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(screen.getByLabelText('Link to your page').value).toBe(`${window.location.origin}/gyms/canal-street-gym`);
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeTruthy();
  });

  it('a gym whose plan has ended cannot change its page', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    drawSheet({ readOnly: true });
    await screen.findByRole('checkbox', { name: 'Show my page' });
    expect(tick('Show my page').disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Save' }).disabled).toBe(true);
  });

  it('the code for a website shows the form alone, from this page', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    drawSheet();
    const code = await screen.findByLabelText('Code for your website');
    expect(code.value).toContain(`src="${window.location.origin}/gyms/canal-street-gym?embed=1"`);
    expect(code.value).toContain('title="Get in touch with Canal Street Gym"');
  });
});

describe("the gym's own facilities", () => {
  it("are added to the same list, ticked; untick takes one off; the list's own words tick the list's facility", async () => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    drawSheet();
    await screen.findByRole('checkbox', { name: 'Show my page' });
    addOwn('  Rooftop   track ');
    expect(tick('Rooftop track').getAttribute('aria-checked')).toBe('true');
    expect(screen.getByLabelText('Add a facility').value).toBe('');
    // "showers" is the list's Showers: ticked there, not added twice.
    addOwn('showers');
    expect(tick('Showers').getAttribute('aria-checked')).toBe('true');
    expect(screen.getAllByRole('checkbox', { name: /showers/i })).toHaveLength(1);
    // The same one again is not added twice.
    addOwn('rooftop track');
    expect(screen.getAllByRole('checkbox', { name: /rooftop track/i })).toHaveLength(1);
    fireEvent.click(tick('Rooftop track'));
    expect(screen.queryByRole('checkbox', { name: 'Rooftop track' })).toBeNull();
    expect(api.setGymPage).not.toHaveBeenCalled();
  });

  it('stops at ten, and says how to add another', async () => {
    const ten = Array.from({ length: 10 }, (_, i) => `Own ${i + 1}`);
    api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, ownFacilities: ten } } });
    drawSheet();
    await screen.findByRole('checkbox', { name: 'Own 10' });
    addOwn('Eleventh');
    expect(screen.getByRole('alert').textContent).toBe('You can add up to 10 of your own. Untick one to add another.');
    expect(screen.queryByRole('checkbox', { name: 'Eleventh' })).toBeNull();
  });

  it('a manager sees them, and no box to add one', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, ownFacilities: ['Boxing ring'], mayChange: false } } });
    drawSheet();
    await screen.findByRole('checkbox', { name: 'Boxing ring' });
    expect(tick('Boxing ring').disabled).toBe(true);
    expect(screen.queryByLabelText('Add a facility')).toBeNull();
  });
});

describe('memberships on the page (Q1)', () => {
  const GOLD = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const TRIAL = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  const LINES = [
    { typeId: GOLD, name: 'Gold Monthly', price: '£45.00 every month', ask: 'join', shown: true },
    { typeId: TRIAL, name: '7-day trial', price: 'Free', ask: 'trial', shown: false },
  ];
  const OWNER = { name: 'Canal Street Gym', slug: 'canal-street', privileges: ['org.manage', 'members.confirm', 'memberships.manage'] };

  it("ticks are saved with Save, and only when they changed: a save of the words never sends them", async () => {
    api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, memberships: LINES } } });
    api.setGymPage.mockImplementation((_gym, body) => Promise.resolve({ data: { page: { ...PAGE, ...body, memberships: LINES } } }));
    drawSheet({ gym: OWNER });
    await screen.findByRole('checkbox', { name: 'Gold Monthly' });
    expect(tick('Gold Monthly').getAttribute('aria-checked')).toBe('true');
    expect(tick('7-day trial').getAttribute('aria-checked')).toBe('false');
    expect(screen.getByText('£45.00 every month')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('About us'), { target: { value: 'Open late.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('Saved. Your page is off.');
    expect(api.setGymPage.mock.calls[0][1]).not.toHaveProperty('shownMemberships');

    cleanup();
    api.setGymPage.mockClear();
    drawSheet({ gym: OWNER });
    await screen.findByRole('checkbox', { name: 'Gold Monthly' });
    fireEvent.click(tick('7-day trial'));
    fireEvent.click(tick('Gold Monthly'));
    expect(api.setGymPage).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('Saved. Your page is off.');
    expect(api.setGymPage.mock.calls[0][1]).toEqual({ shown: false, about: '', facilities: [], ownFacilities: [], shownMemberships: [TRIAL] });
  });

  it('a line archived elsewhere: the save is refused in words, and the panel keeps only lines that still exist', async () => {
    const changed = { response: { status: 409, data: { error: 'memberships_changed', message: 'Your price list was changed somewhere else. Check the memberships ticked and press Save again.' } } };
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, memberships: LINES } } }).mockResolvedValue({ data: { page: { ...PAGE, memberships: [LINES[0]] } } });
    api.setGymPage.mockRejectedValueOnce(Object.assign(new Error('409'), changed));
    drawSheet({ gym: OWNER });
    await screen.findByRole('checkbox', { name: '7-day trial' });
    fireEvent.click(tick('7-day trial'));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Your price list was changed somewhere else. Check the memberships ticked and press Save again.');
    expect(screen.queryByRole('checkbox', { name: '7-day trial' })).toBeNull();
    // Nothing left to save: the trial is gone, and Gold Monthly is as saved.
    expect(screen.getByRole('button', { name: 'Save' }).disabled).toBe(true);
  });

  it('no memberships yet: a button to the place to add them, for whoever may; a line saying who can, for whoever may not', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, memberships: [] } } });
    drawSheet({ gym: OWNER });
    expect(await screen.findByText('You have no memberships yet.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Add memberships' }).getAttribute('href')).toBe('/console/canal-street/memberships');
    cleanup();
    drawSheet({ gym: { name: 'Canal Street Gym', slug: 'canal-street', privileges: ['members.confirm'] } });
    expect(await screen.findByText('The owner can add them.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Add memberships' })).toBeNull();
  });

  it('a manager sees the ticks and cannot change them', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, memberships: LINES, mayChange: false } } });
    drawSheet();
    await screen.findByRole('checkbox', { name: 'Gold Monthly' });
    expect(tick('Gold Monthly').disabled).toBe(true);
    expect(tick('7-day trial').disabled).toBe(true);
  });
});

describe('photos (20c-iv-b)', () => {
  const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const NEW = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const withPhotos = (ids, over = {}) => ({ ...PAGE, photos: ids.map((id) => ({ id, width: 800, height: 600, uploadKey: `key-${id}` })), ...over });
  const pick = (...names) =>
    fireEvent.change(screen.getByLabelText('Choose photos'), { target: { files: names.map((name) => new File(['x'], name, { type: 'image/jpeg' })) } });

  it('nothing is sent until Save; then the removed one goes, the new one is added, and the new main photo is put first', async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: withPhotos([A, B]) } });
    api.removeGymPagePhoto.mockResolvedValue({ data: { photos: [{ id: B, width: 800, height: 600 }] } });
    api.addGymPagePhoto.mockResolvedValue({ data: { photo: { id: NEW, width: 2000, height: 1500 } } });
    api.orderGymPagePhotos.mockResolvedValue({ data: { photos: [] } });
    drawSheet();
    await screen.findByRole('img', { name: 'Photo 1 of 2, the main photo' });
    expect(screen.getByRole('img', { name: 'Photo 1 of 2, the main photo' }).getAttribute('src')).toContain(`/v1/orgs/${GYM}/page/photos/${A}`);
    expect(screen.getByText('2 of 10 photos')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Remove photo 1' }));
    pick('front-desk.jpg');
    await screen.findByText('Not saved');
    fireEvent.click(screen.getByRole('button', { name: 'Make photo 2 the main photo' }));
    expect(screen.getByRole('img', { name: 'Photo 1 of 2, the main photo' }).getAttribute('src')).toBe('blob:front-desk.jpg');
    expect(api.removeGymPagePhoto).not.toHaveBeenCalled();
    expect(api.addGymPagePhoto).not.toHaveBeenCalled();

    api.getGymPage.mockResolvedValueOnce({ data: { page: withPhotos([NEW, B]) } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('Saved. Your page is off.');
    expect(api.setGymPage).not.toHaveBeenCalled();
    expect(api.removeGymPagePhoto).toHaveBeenCalledWith(GYM, A);
    expect(api.addGymPagePhoto).toHaveBeenCalledWith(GYM, 'b64-front-desk.jpg', 'key-front-desk.jpg');
    expect(api.orderGymPagePhotos).toHaveBeenCalledWith(GYM, [NEW, B]);
    // Removed before added, added before ordered.
    const order = (fn) => fn.mock.invocationCallOrder[0];
    expect(order(api.removeGymPagePhoto)).toBeLessThan(order(api.addGymPagePhoto));
    expect(order(api.addGymPagePhoto)).toBeLessThan(order(api.orderGymPagePhotos));
    expect(screen.queryByText('Not saved')).toBeNull();
  });

  it('a refused photo leaves what was saved on screen, and the photos not yet sent to try again', async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: withPhotos([A]) } });
    api.addGymPagePhoto
      .mockResolvedValueOnce({ data: { photo: { id: NEW, width: 2000, height: 1500 } } })
      .mockRejectedValueOnce({ response: { status: 409, data: { error: 'photos_full', message: 'Your page has 10 photos, the most it can show. Remove one to add another.' } } });
    drawSheet();
    await screen.findByRole('img', { name: 'Photo 1 of 1, the main photo' });
    pick('one.jpg', 'two.jpg');
    await screen.findAllByText('Not saved');
    // The server keeps "one.jpg" under the key it was sent with.
    api.getGymPage.mockResolvedValueOnce({
      data: { page: { ...PAGE, photos: [...withPhotos([A]).photos, { id: NEW, width: 2000, height: 1500, uploadKey: 'key-one.jpg' }] } },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('Your page has 10 photos, the most it can show. Remove one to add another.');
    expect(screen.getAllByRole('img')).toHaveLength(3);
    expect(screen.getAllByText('Not saved')).toHaveLength(1);
    expect(screen.getByRole('img', { name: 'Photo 3 of 3' }).getAttribute('src')).toBe('blob:two.jpg');
  });

  it('a photo kept whose reply was lost is shown once, as saved, and never sent again (review L3)', async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: withPhotos([A]) } });
    // The server kept "one.jpg", and the phone's network lost its reply.
    api.addGymPagePhoto.mockRejectedValueOnce(new Error('Network Error'));
    drawSheet();
    await screen.findByRole('img', { name: 'Photo 1 of 1, the main photo' });
    pick('one.jpg', 'two.jpg');
    await screen.findAllByText('Not saved');
    const kept = { id: NEW, width: 2000, height: 1500, uploadKey: 'key-one.jpg' };
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...withPhotos([A]), photos: [...withPhotos([A]).photos, kept] } } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getAllByRole('img')).toHaveLength(3));
    expect(screen.getAllByText('Not saved')).toHaveLength(1);
    expect(screen.getByRole('img', { name: 'Photo 2 of 3' }).getAttribute('src')).toContain(`/page/photos/${NEW}`);
    expect(screen.getByRole('img', { name: 'Photo 3 of 3' }).getAttribute('src')).toBe('blob:two.jpg');
    // Save again sends only the one not kept, under its own key.
    api.addGymPagePhoto.mockReset();
    api.addGymPagePhoto.mockResolvedValue({ data: { photo: { id: B, width: 2000, height: 1500, uploadKey: 'key-two.jpg' } } });
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, photos: [...withPhotos([A]).photos, kept, { id: B, width: 2000, height: 1500, uploadKey: 'key-two.jpg' }] } } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('Saved. Your page is off.');
    expect(api.addGymPagePhoto).toHaveBeenCalledTimes(1);
    expect(api.addGymPagePhoto).toHaveBeenCalledWith(GYM, 'b64-two.jpg', 'key-two.jpg');
  });

  it('while photos are being made ready, nothing else in the panel can be changed, Cancel included (review L7)', async () => {
    const { preparePagePhoto } = await import('./gymPagePhotos');
    let finish = () => undefined;
    preparePagePhoto.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ key: 'new-slow', uploadKey: 'key-slow', base64: 'b64-slow', preview: 'blob:slow' });
        }),
    );
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    drawSheet();
    await screen.findByText('No photos yet.');
    fireEvent.click(tick('Showers'));
    pick('slow.jpg');
    await screen.findByText('Getting photos ready…');
    expect(screen.getByRole('button', { name: 'Cancel' }).disabled).toBe(true);
    expect(tick('Show my page').disabled).toBe(true);
    finish();
    await screen.findByText('Not saved');
    expect(screen.getByRole('button', { name: 'Cancel' }).disabled).toBe(false);
    // What was ticked before the photo is still ticked: nothing was undone behind the wait.
    expect(tick('Showers').getAttribute('aria-checked')).toBe('true');
  });

  it("says which photos could not be opened, and adds the rest", async () => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    drawSheet();
    await screen.findByText('No photos yet.');
    pick('IMG_2041.heic', 'squat-rack.jpg');
    expect((await screen.findByRole('alert')).textContent).toBe("We couldn't open “IMG_2041.heic”. Choose a JPEG, PNG or WebP photo.");
    expect(screen.getAllByRole('img')).toHaveLength(1);
  });

  it('every photo is shown whole, and a tap opens it full size, a new one before Save too (Kd, click-through)', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: withPhotos([A, B]) } });
    const closed = vi.fn();
    drawSheet({ onClose: closed });
    await screen.findByRole('img', { name: 'Photo 1 of 2, the main photo' });
    pick('front-desk.jpg');
    await screen.findByText('Not saved');
    for (const img of screen.getAllByRole('img')) {
      expect(img.className).toContain('object-contain');
      expect(img.className).not.toContain('object-cover');
    }
    fireEvent.click(screen.getByRole('button', { name: 'Open photo 3 full size' }));
    const viewer = screen.getByRole('dialog', { name: 'Photo 3 of 3' });
    expect(within(viewer).getByRole('img').getAttribute('src')).toBe('blob:front-desk.jpg');
    fireEvent.click(within(viewer).getByRole('button', { name: 'Next photo' }));
    expect(within(screen.getByRole('dialog', { name: 'Photo 1 of 3' })).getByRole('img').getAttribute('src')).toContain(`/page/photos/${A}`);
    // Where a real key lands: the photo's own button has the keys, and the panel listens on the document.
    expect(document.activeElement.getAttribute('aria-label')).toBe('Close');
    expect(viewer.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document.activeElement, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: /Photo/ })).toBeNull();
    expect(closed).not.toHaveBeenCalled();
    expect(screen.queryByText('Your changes to your page are not saved.')).toBeNull();
    // The panel is still open, and nothing was sent.
    expect(screen.getByRole('dialog', { name: 'Your gym page' })).toBeTruthy();
    expect(api.addGymPagePhoto).not.toHaveBeenCalled();
  });

  it('ten photos: Add photos cannot be pressed', async () => {
    const ten = Array.from({ length: 10 }, (_, i) => `00000000-0000-4000-8000-0000000000${String(i).padStart(2, '0')}`);
    api.getGymPage.mockResolvedValue({ data: { page: withPhotos(ten) } });
    drawSheet();
    await screen.findByText('10 of 10 photos');
    expect(screen.getByRole('button', { name: 'Add photos' }).disabled).toBe(true);
  });

  it('a manager sees the photos and nothing to change them with', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: withPhotos([A, B], { mayChange: false }) } });
    drawSheet();
    await screen.findByRole('img', { name: 'Photo 1 of 2, the main photo' });
    expect(screen.queryByRole('button', { name: 'Add photos' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Remove photo/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /main photo/ })).toBeNull();
  });
});

describe('the logo (Q2)', () => {
  const LOGO = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const NEXT = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  const pickLogo = (name, type = 'image/png') => fireEvent.change(screen.getByLabelText('Choose a logo'), { target: { files: [new File(['x'], name, { type })] } });
  const logoImg = () => screen.queryByRole('img', { name: 'Canal Street Gym logo' });

  it('no logo: the name in its place; a picked logo waits for Save, then is sent once and shown from the server', async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, logo: null } } });
    api.setGymPageLogo.mockResolvedValue({ data: { logo: { id: LOGO } } });
    drawSheet();
    await screen.findByText('No logo yet. Your page shows your name.');
    expect(screen.getAllByText('Canal Street Gym')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Remove logo' })).toBeNull();

    pickLogo('harbour.png');
    await screen.findByText('Not saved');
    expect(logoImg().getAttribute('src')).toBe('blob:harbour.png');
    expect(screen.getByRole('button', { name: 'Change logo' })).toBeTruthy();
    expect(api.setGymPageLogo).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Save' }).disabled).toBe(false);

    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, logo: { id: LOGO } } } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('Saved. Your page is off.');
    expect(api.setGymPageLogo).toHaveBeenCalledTimes(1);
    expect(api.setGymPageLogo).toHaveBeenCalledWith(GYM, 'b64-harbour.png');
    expect(api.setGymPage).not.toHaveBeenCalled();
    expect(api.removeGymPageLogo).not.toHaveBeenCalled();
    expect(screen.queryByText('Not saved')).toBeNull();
    expect(logoImg().getAttribute('src')).toContain(`/v1/orgs/${GYM}/page/logo/${LOGO}`);
    expect(screen.getByRole('button', { name: 'Save' }).disabled).toBe(true);
  });

  it('Remove logo takes it off on Save, and the name shows in its place', async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, logo: { id: LOGO } } } });
    api.removeGymPageLogo.mockResolvedValue({ data: { logo: null } });
    drawSheet();
    await waitFor(() => expect(logoImg()).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Remove logo' }));
    expect(logoImg()).toBeNull();
    // The page still shows it until Save, so the panel says what Save will do, never "No logo yet".
    expect(screen.getByText('Not saved')).toBeTruthy();
    expect(screen.getByText('Your logo will be removed when you save. Your page will then show your name.')).toBeTruthy();
    expect(screen.queryByText('No logo yet. Your page shows your name.')).toBeNull();
    expect(api.removeGymPageLogo).not.toHaveBeenCalled();

    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, logo: null } } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('Saved. Your page is off.');
    expect(api.removeGymPageLogo).toHaveBeenCalledWith(GYM);
    expect(api.setGymPageLogo).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Choose logo' })).toBeTruthy();
    expect(screen.queryByText('Not saved')).toBeNull();
    expect(screen.getByText('No logo yet. Your page shows your name.')).toBeTruthy();
  });

  it('a new logo chosen over the saved one can be dropped for the saved one, the rest of the panel kept; Remove then removes the saved one', async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, logo: { id: LOGO } } } });
    drawSheet();
    await waitFor(() => expect(logoImg()).toBeTruthy());
    // Nothing chosen yet: nothing to go back to.
    expect(screen.queryByRole('button', { name: 'Keep the saved logo' })).toBeNull();
    fireEvent.change(screen.getByLabelText(/About us/), { target: { value: 'Open early.' } });
    pickLogo('harbour.png');
    await screen.findByText('Not saved');
    expect(logoImg().getAttribute('src')).toBe('blob:harbour.png');

    fireEvent.click(screen.getByRole('button', { name: 'Keep the saved logo' }));
    expect(logoImg().getAttribute('src')).toContain(`/page/logo/${LOGO}`);
    expect(screen.queryByText('Not saved')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Keep the saved logo' })).toBeNull();
    expect(screen.getByLabelText(/About us/).value).toBe('Open early.');

    fireEvent.click(screen.getByRole('button', { name: 'Remove logo' }));
    expect(screen.getByText('Your logo will be removed when you save. Your page will then show your name.')).toBeTruthy();
    api.setGymPage.mockImplementation((_gym, body) => Promise.resolve({ data: { page: { ...PAGE, ...body } } }));
    api.removeGymPageLogo.mockResolvedValue({ data: { logo: null } });
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, about: 'Open early.', logo: null } } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('Saved. Your page is off.');
    expect(api.setGymPage).toHaveBeenCalledWith(GYM, expect.objectContaining({ about: 'Open early.' }));
    expect(api.removeGymPageLogo).toHaveBeenCalledWith(GYM);
    expect(api.setGymPageLogo).not.toHaveBeenCalled();
  });

  it('a new logo on a page with none has no Keep the saved logo: Remove drops the choice', async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, logo: null } } });
    drawSheet();
    await screen.findByText('No logo yet. Your page shows your name.');
    pickLogo('harbour.png');
    await screen.findByText('Not saved');
    expect(screen.queryByRole('button', { name: 'Keep the saved logo' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Remove logo' }));
    expect(screen.queryByText('Not saved')).toBeNull();
    expect(screen.getByText('No logo yet. Your page shows your name.')).toBeTruthy();
  });

  it('a small logo says it may print blurry; a big one says nothing', async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, logo: null } } });
    drawSheet();
    await screen.findByRole('button', { name: 'Choose logo' });
    pickLogo('tiny.png');
    await screen.findByText('This logo is small (160 × 40 pixels), so it may look blurry when printed. Use a bigger file if you have one.');
    pickLogo('big.png');
    await waitFor(() => expect(logoImg().getAttribute('src')).toBe('blob:big.png'));
    expect(screen.queryByText(/may look blurry/)).toBeNull();
  });

  it('a saved logo too small to print sharply says so once it has loaded', async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, logo: { id: LOGO } } } });
    drawSheet();
    await waitFor(() => expect(logoImg()).toBeTruthy());
    Object.defineProperty(logoImg(), 'naturalWidth', { value: 120 });
    Object.defineProperty(logoImg(), 'naturalHeight', { value: 120 });
    fireEvent.load(logoImg());
    await screen.findByText('This logo is small (120 × 120 pixels), so it may look blurry when printed. Use a bigger file if you have one.');
  });

  it('a logo that cannot be used is named and said why; what was there stays', async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, logo: { id: LOGO } } } });
    drawSheet();
    await waitFor(() => expect(logoImg()).toBeTruthy());
    pickLogo('logo.svg', 'image/svg+xml');
    await screen.findByText('We couldn\'t open “logo.svg”. Choose a PNG, JPEG or WebP logo.');
    pickLogo('broken.png');
    await screen.findByText('We couldn\'t open “broken.png”. Choose a PNG, JPEG or WebP logo.');
    expect(logoImg().getAttribute('src')).toContain(`/page/logo/${LOGO}`);
    expect(screen.getByRole('button', { name: 'Save' }).disabled).toBe(true);
  });

  it('a refused save says why and keeps the picked logo, to send again with the next Save', async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, logo: { id: LOGO } } } });
    api.setGymPageLogo
      .mockRejectedValueOnce({ response: { status: 400, data: { error: 'photo_damaged', message: "We couldn't read this logo. Choose another file, or save it again and choose it." } } })
      .mockResolvedValueOnce({ data: { logo: { id: NEXT } } });
    drawSheet();
    await waitFor(() => expect(logoImg()).toBeTruthy());
    pickLogo('harbour.png');
    await screen.findByText('Not saved');
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, logo: { id: LOGO } } } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText("We couldn't read this logo. Choose another file, or save it again and choose it.");
    expect(screen.getByText('Not saved')).toBeTruthy();
    expect(logoImg().getAttribute('src')).toBe('blob:harbour.png');

    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, logo: { id: NEXT } } } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('Saved. Your page is off.');
    expect(api.setGymPageLogo).toHaveBeenCalledTimes(2);
    expect(logoImg().getAttribute('src')).toContain(`/page/logo/${NEXT}`);
  });

  it("a tap on the logo opens it full size on the page's own light colour, a new one before Save too (Kd, click-through)", async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, logo: { id: LOGO } } } });
    drawSheet();
    await waitFor(() => expect(logoImg()).toBeTruthy());
    expect(screen.getByText(/Select your logo to see it full size./)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open your logo full size' }));
    const big = screen.getByRole('dialog', { name: 'Canal Street Gym logo' });
    expect(within(big).getByText('Your logo')).toBeTruthy();
    const shown = within(big).getByRole('img', { name: 'Canal Street Gym logo' });
    expect(shown.getAttribute('src')).toContain(`/page/logo/${LOGO}`);
    // Never dark on dark: the light colour the page itself draws it on.
    expect(shown.parentElement.style.background).toBe('rgb(246, 245, 242)');
    expect(PUBLIC_PAGE_BACKGROUND).toBe('#F6F5F2');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Canal Street Gym logo' })).toBeNull();
    // The panel is still open, the logo as it was.
    expect(screen.getByRole('dialog', { name: 'Your gym page' })).toBeTruthy();

    pickLogo('harbour.png');
    await screen.findByText('Not saved');
    fireEvent.click(screen.getByRole('button', { name: 'Open your logo full size' }));
    expect(within(screen.getByRole('dialog', { name: 'Canal Street Gym logo' })).getByRole('img', { name: 'Canal Street Gym logo' }).getAttribute('src')).toBe('blob:harbour.png');
  });

  it('no logo: nothing to tap, and the line does not offer it', async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, logo: null } } });
    drawSheet();
    await screen.findByText('No logo yet. Your page shows your name.');
    expect(screen.queryByRole('button', { name: 'Open your logo full size' })).toBeNull();
    expect(screen.queryByText(/Select your logo/)).toBeNull();
  });

  it('a manager sees the logo and nothing to change it with', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, logo: { id: LOGO }, mayChange: false } } });
    drawSheet();
    await waitFor(() => expect(logoImg()).toBeTruthy());
    expect(screen.queryByRole('button', { name: /Choose logo|Change logo|Remove logo/ })).toBeNull();
    expect(screen.queryByLabelText('Choose a logo')).toBeNull();
    // Seeing it full size is not a change: a manager may.
    expect(screen.getByRole('button', { name: 'Open your logo full size' })).toBeTruthy();
  });
});

describe('the look and colour, and the preview (Q3)', () => {
  const HOURS = { mode: 'open_24h', timezone: 'Europe/London', clockFormat: '24h', week: [], savedWeek: [], closures: [] };
  const GOLD = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const LINES = [
    { typeId: GOLD, name: 'Gold Monthly', description: null, ask: 'join', free: false, price: '£45.00 every month', amount: '£45.00', per: 'every month', details: [], shown: true },
    { typeId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', name: 'Staff rate', description: null, ask: 'join', free: false, price: '£10.00 every month', amount: '£10.00', per: 'every month', details: [], shown: false },
  ];
  const look = (name, inside = document.body) => within(within(inside).getByRole('radiogroup', { name: 'Look' })).getByRole('radio', { name: new RegExp(`^${name}`) });
  const colour = (name, inside = document.body) => within(within(inside).getByRole('radiogroup', { name: 'Colour' })).getByRole('radio', { name });

  it('a look and colour picked wait for Save, are sent once with it, and a save of the words alone never sends them', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    api.setGymPage.mockImplementation((_gym, body) => Promise.resolve({ data: { page: { ...PAGE, ...body } } }));
    drawSheet();
    await screen.findByRole('checkbox', { name: 'Show my page' });
    // A page never given a look shows the one it has: Clean, orange.
    expect(look('Clean').getAttribute('aria-checked')).toBe('true');
    expect(colour('Orange').getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText('Colour: Orange')).toBeTruthy();

    fireEvent.click(look('Bold'));
    fireEvent.click(colour('Blue'));
    expect(look('Bold').getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText('Colour: Blue')).toBeTruthy();
    expect(screen.getByText('Not saved')).toBeTruthy();
    expect(api.setGymPage).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('Saved. Your page is off.');
    expect(api.setGymPage).toHaveBeenCalledTimes(1);
    expect(api.setGymPage).toHaveBeenCalledWith(GYM, { shown: false, about: '', facilities: [], ownFacilities: [], look: 'bold', colour: 'blue' });
    expect(screen.queryByText('Not saved')).toBeNull();

    fireEvent.change(screen.getByLabelText('About us'), { target: { value: 'Open late.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.setGymPage).toHaveBeenCalledTimes(2));
    expect(api.setGymPage.mock.calls[1][1]).toEqual({ shown: false, about: 'Open late.', facilities: [], ownFacilities: [] });
  });

  it('Cancel puts back the saved look and colour', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, look: 'calm', colour: 'teal' } } });
    drawSheet();
    await screen.findByRole('checkbox', { name: 'Show my page' });
    expect(look('Calm').getAttribute('aria-checked')).toBe('true');
    fireEvent.click(colour('Pink'));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(colour('Teal').getAttribute('aria-checked')).toBe('true');
    expect(api.setGymPage).not.toHaveBeenCalled();
  });

  it('the preview draws the page with what is in the panel, not saved yet, and sends nothing', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, memberships: LINES } } });
    api.getHours.mockResolvedValue({ data: { hours: HOURS } });
    drawSheet({ gym: { name: 'Canal Street Gym', city: 'Leeds', orgType: 'gym' } });
    await screen.findByRole('checkbox', { name: 'Show my page' });
    fireEvent.change(screen.getByLabelText('About us'), { target: { value: 'Open late, every day.' } });
    fireEvent.click(tick('Showers'));
    fireEvent.click(look('Big photo'));

    fireEvent.click(screen.getByRole('button', { name: 'Preview my page' }));
    const preview = await screen.findByRole('dialog', { name: 'Preview of your page' });
    expect(within(preview).getByRole('heading', { level: 1, name: 'Canal Street Gym' })).toBeTruthy();
    expect(within(preview).getByText('Open late, every day.')).toBeTruthy();
    expect(within(preview).getByText('Showers')).toBeTruthy();
    expect(within(preview).getByText('Not saved yet. Close the preview and press Save to put this on your page.')).toBeTruthy();
    expect(preview.querySelector('.pg-in').className).toContain('pg-photo');
    // Only the lines ticked to show, as visitors would see them.
    expect(within(preview).getAllByTestId('page-membership').map((li) => within(li).getByRole('heading').textContent)).toEqual(['Gold Monthly']);
    await within(preview).findByText('Open 24 hours');
    expect(api.getHours).toHaveBeenCalledWith(GYM);

    // The look and colour can be tried here too; the panel keeps them.
    fireEvent.click(look('Calm', preview));
    fireEvent.click(colour('Green', preview));
    expect(preview.querySelector('.pg-in').className).toContain('pg-calm');

    // Its form is checked as the page's is, and says nothing was sent.
    fireEvent.change(within(preview).getByLabelText('Name'), { target: { value: 'Asha Rao' } });
    fireEvent.change(within(preview).getByLabelText('Email'), { target: { value: 'asha@example.com' } });
    fireEvent.click(within(preview).getByRole('button', { name: 'Send' }));
    expect(within(preview).getByText('This is a preview, so nothing was sent.')).toBeTruthy();
    fireEvent.click(within(preview).getByRole('button', { name: 'Join' }));
    const join = within(preview).getByTestId('join-box');
    fireEvent.change(within(join).getByLabelText('Name'), { target: { value: 'Asha Rao' } });
    fireEvent.change(within(join).getByLabelText('Email *'), { target: { value: 'asha@example.com' } });
    fireEvent.click(within(join).getByRole('button', { name: 'Join' }));
    expect(within(join).getByText('This is a preview, so nothing was sent.')).toBeTruthy();

    // Phone and computer.
    expect(screen.getByTestId('preview-frame').dataset.size).toBe('computer');
    fireEvent.click(within(preview).getByRole('radio', { name: 'Phone' }));
    expect(screen.getByTestId('preview-frame').dataset.size).toBe('phone');

    // Escape goes back to the panel, its changes kept; nothing was saved.
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Preview of your page' })).toBeNull();
    expect(screen.getByTestId('gym-page-panel')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Keep editing' })).toBeNull();
    expect(look('Calm').getAttribute('aria-checked')).toBe('true');
    expect(colour('Green').getAttribute('aria-checked')).toBe('true');
    expect(screen.getByLabelText('About us').value).toBe('Open late, every day.');
    expect(api.setGymPage).not.toHaveBeenCalled();
  });

  it('a manager sees the look and the preview, and nothing to change them with', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, mayChange: false, look: 'bold', colour: 'red' } } });
    api.getHours.mockResolvedValue({ data: { hours: HOURS } });
    drawSheet();
    await screen.findByText('Only the owner can change this page. You can copy its link.');
    expect(look('Bold').getAttribute('aria-checked')).toBe('true');
    expect(look('Clean').disabled).toBe(true);
    expect(colour('Blue').disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Preview my page' }));
    const preview = await screen.findByRole('dialog', { name: 'Preview of your page' });
    expect(within(preview).getByText('Your page as visitors see it.')).toBeTruthy();
    expect(within(preview).queryByRole('radiogroup', { name: 'Look' })).toBeNull();
    expect(within(preview).queryByRole('radiogroup', { name: 'Colour' })).toBeNull();
    fireEvent.click(within(preview).getByRole('button', { name: 'Close preview' }));
    expect(screen.queryByRole('dialog', { name: 'Preview of your page' })).toBeNull();
  });

  it('opening hours that cannot be read leave the preview without them, and say so', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    api.getHours.mockRejectedValue(new Error('offline'));
    drawSheet();
    await screen.findByRole('checkbox', { name: 'Show my page' });
    fireEvent.click(screen.getByRole('button', { name: 'Preview my page' }));
    const preview = await screen.findByRole('dialog', { name: 'Preview of your page' });
    expect(await within(preview).findByText('Your opening hours could not be loaded, so this preview leaves them out.')).toBeTruthy();
    expect(within(preview).getByRole('heading', { level: 1, name: 'Canal Street Gym' })).toBeTruthy();
  });
});

describe("a lead's messages from the page", () => {
  const LEAD = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const lead = (over = {}) =>
    leadSchema.parse({
      id: LEAD,
      fullName: 'Maria Park',
      email: 'maria.park@example.com',
      phone: null,
      source: 'social',
      status: 'new',
      notes: '',
      mayEmail: false,
      entryId: null,
      onList: false,
      createdAt: '2026-09-20T10:00:00.000Z',
      statusChangedAt: '2026-09-20T10:00:00.000Z',
      followUp: { sent: 0, dueOn: null, dueNow: false, overdue: false, lastSentAt: null },
      ...over,
    });
  const drawLead = () =>
    render(
      <MemoryRouter>
        <LeadSheet gymId={GYM} leadId={LEAD} orgSlug="gym" words={WORDS} readOnly={false} onClose={() => undefined} onChanged={() => undefined} />
      </MemoryRouter>,
    );

  it('lists what the person sent, as they typed it', async () => {
    api.getLead.mockResolvedValue({ data: { lead: lead({ enquiredAt: '2026-09-27T09:00:00.000Z' }) } });
    api.getLeadEnquiries.mockResolvedValue({
      data: {
        enquiries: [
          {
            id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
            fullName: 'M Park',
            email: 'someone.else@example.com',
            phone: '+447700900456',
            source: 'social',
            message: 'Still thinking',
            mayEmail: true,
            createdAt: '2026-09-27T09:00:00.000Z',
          },
        ],
      },
    });
    drawLead();
    const box = await screen.findByTestId('page-messages');
    await within(box).findByText('Still thinking');
    expect(api.getLeadEnquiries).toHaveBeenCalledWith(GYM, LEAD);
    expect(within(box).getByText('M Park · someone.else@example.com · +447700900456')).toBeTruthy();
    expect(within(box).getByText('Heard of you from: Social media')).toBeTruthy();
    expect(within(box).getByText('Happy to hear from you by email')).toBeTruthy();
  });

  it('a lead who never sent the form shows no messages and asks for none', async () => {
    api.getLead.mockResolvedValue({ data: { lead: lead() } });
    drawLead();
    await screen.findByRole('heading', { name: 'Maria Park' });
    await waitFor(() => expect(api.getLead).toHaveBeenCalled());
    expect(screen.queryByTestId('page-messages')).toBeNull();
    expect(api.getLeadEnquiries).not.toHaveBeenCalled();
  });
});
