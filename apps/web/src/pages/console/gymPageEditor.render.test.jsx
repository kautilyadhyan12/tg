// Your page (ROADMAP Stage 2 item 29, Q3; 20c-iv-a to Q2 before it): the business's page, set up and changed on the page
// itself, and what Leads shows of its form.
//
// THE WORST THING THIS SCREEN COULD DO: show visitors a part the business hid, or changes it never saved — or switch a
// page on by mistake, or let staff who may not change it believe they have. So the first tests: moving, hiding and adding
// back are sent only with Save, in the order on screen; nothing is saved until Save, and Save sends exactly what is on
// screen; a manager sees the page with nothing to change. (That a hidden part is never drawn for a visitor, its words
// present or not, is gymPublicPage.render.test.jsx's first test; that the server never sends it, the api's.)
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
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
const current = vi.hoisted(() => ({ org: null }));
vi.mock('./useConsoleOrg', () => ({ useConsoleOrg: () => ({ loading: false, error: null, org: current.org, notFound: false, reload: () => {} }) }));

const ConsoleGymPage = (await import('./GymPageEditor')).default;
const LeadSheet = (await import('./LeadSheet')).default;

const GYM = '11111111-1111-4111-8111-111111111111';
const WORDS = { it: 'gym', people: 'members', person: 'member', peopleCap: 'Members' };
const ORG = { id: GYM, name: 'Canal Street Gym', slug: 'canal-street', orgType: 'gym', privileges: ['org.manage', 'members.confirm'] };
// As the server sends it: a page saved before (`setUp`), its parts in the order it was given.
const PAGE = { shown: false, about: '', facilities: [], ownFacilities: [], photos: [], slug: 'canal-street-gym', mayChange: true, setUp: true };
/** A price line as the server sends it to staff (`gymPageMembershipChoiceSchema`). */
const line = (typeId, name, over = {}) => ({ typeId, name, description: null, ask: 'join', free: false, price: '£45.00 every month', amount: '£45.00', per: 'every month', details: [], shown: true, ...over });
const HOURS = { mode: 'open_24h', timezone: 'Europe/London', clockFormat: '24h', week: [], savedWeek: [], closures: [] };

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
  api.getHours.mockResolvedValue({ data: { hours: null } });
});
afterEach(() => cleanup());

/** Your page, as its address opens it, with a link to Leads beside it (the menu's, which the leave guard holds). */
const drawPage = (org = {}) => {
  current.org = { ...ORG, ...org };
  return render(
    <MemoryRouter initialEntries={['/console/canal-street/page']}>
      <Routes>
        <Route
          path="/console/:orgSlug/page"
          element={
            <>
              <Link to="/console/canal-street/leads">Leads</Link>
              <ConsoleGymPage />
            </>
          }
        />
        <Route path="*" element={<p>The Leads page</p>} />
      </Routes>
    </MemoryRouter>,
  );
};
const tick = (name, inside = document.body) => within(inside).getByRole('checkbox', { name });
const frame = () => screen.getByTestId('page-frame');
const drawnParts = () => [...frame().querySelectorAll('[data-part]')].map((el) => el.dataset.part);
const barOf = (part) => frame().querySelector(`[data-part="${part}"] .c-pged-bar`);
/** Press Edit on a part of the page; its box, under its bar. */
const open = async (part) => {
  await waitFor(() => expect(barOf(part)).toBeTruthy());
  fireEvent.click(within(barOf(part)).getByRole('button', { name: 'Edit' }));
  return frame().querySelector(`[data-part="${part}"] .c-pged-box`);
};
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }));
const addOwn = (box, text) => {
  fireEvent.change(within(box).getByLabelText('Add a facility'), { target: { value: text } });
  fireEvent.click(within(box).getByRole('button', { name: 'Add' }));
};

describe('the worst thing: a part shown that was hidden, or a change sent before Save', () => {
  const FULL = { ...PAGE, about: 'Open late.', facilities: ['showers'], parts: ['about', 'memberships', 'facilities', 'photos', 'hours'] };

  it('moving, hiding and adding back are drawn at once and sent only with Save, in the order on screen', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: FULL } });
    api.setGymPage.mockImplementation((_gym, body) => Promise.resolve({ data: { page: { ...FULL, ...body } } }));
    drawPage();
    await waitFor(() => expect(drawnParts()).toEqual(['top', 'about', 'memberships', 'facilities', 'photos', 'add', 'hours', 'contact']));
    expect(within(frame()).getByRole('link', { name: 'About us' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Move Facilities up' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hide Photos' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hide About us' }));
    expect(drawnParts()).toEqual(['top', 'facilities', 'memberships', 'add', 'hours', 'contact']);
    // A hidden part leaves the page and its menu, its words still kept.
    expect(within(frame()).queryAllByText('Open late.')).toHaveLength(0);
    expect(within(frame()).queryByRole('link', { name: 'About us' })).toBeNull();

    // Add section offers what is hidden, and puts it where the button is.
    fireEvent.click(screen.getByRole('button', { name: 'Add section' }));
    const adding = screen.getByRole('region', { name: 'Add section' });
    expect(within(adding).getAllByRole('button', { name: /^Add / }).map((b) => b.getAttribute('aria-label'))).toEqual(['Add About us', 'Add Photos']);
    fireEvent.click(within(adding).getByRole('button', { name: 'Add Photos' }));
    expect(drawnParts()).toEqual(['top', 'facilities', 'memberships', 'photos', 'add', 'hours', 'contact']);
    expect(api.setGymPage).not.toHaveBeenCalled();
    expect(screen.getByText('Not saved yet. Press Save to put your changes on your page.')).toBeTruthy();

    save();
    await screen.findByText('Saved. Your page is off.');
    expect(api.setGymPage).toHaveBeenCalledTimes(1);
    expect(api.setGymPage).toHaveBeenCalledWith(GYM, { shown: false, about: 'Open late.', facilities: ['showers'], ownFacilities: [], parts: ['facilities', 'memberships', 'photos', 'hours'] });
  });

  it('the first part cannot go up nor the last down; Cancel puts the saved order back', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: FULL } });
    drawPage();
    await screen.findByRole('button', { name: 'Move About us up' });
    expect(screen.getByRole('button', { name: 'Move About us up' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Move Opening hours down' }).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Move About us down' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hide Opening hours' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(drawnParts()).toEqual(['top', 'about', 'memberships', 'facilities', 'photos', 'add', 'hours', 'contact']);
    expect(api.setGymPage).not.toHaveBeenCalled();
  });

  it('nothing is saved until Save, and Save sends exactly what is on screen', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    api.setGymPage.mockImplementation((_gym, body) => Promise.resolve({ data: { page: { ...PAGE, ...body } } }));
    drawPage();
    await screen.findByRole('checkbox', { name: 'Show my page' });
    expect(screen.getByRole('button', { name: 'Save' }).disabled).toBe(true);

    fireEvent.click(tick('Show my page'));
    const about = await open('about');
    fireEvent.change(within(about).getByLabelText('About us'), { target: { value: '  Open late.  ' } });
    // The page follows what is typed, before Save.
    expect(within(frame()).getAllByText('Open late.').length).toBeGreaterThan(0);
    const facilities = await open('facilities');
    // One box at a time.
    expect(screen.queryByRole('region', { name: 'Edit About us' })).toBeNull();
    fireEvent.click(tick('Showers', facilities));
    fireEvent.click(tick('Free weights', facilities));
    addOwn(facilities, 'Boxing ring');
    expect(api.setGymPage).not.toHaveBeenCalled();

    save();
    await screen.findByText('Saved. Your page is on.');
    expect(api.setGymPage).toHaveBeenCalledTimes(1);
    expect(api.setGymPage).toHaveBeenCalledWith(GYM, {
      shown: true,
      about: 'Open late.',
      facilities: ['free_weights', 'showers'],
      ownFacilities: ['Boxing ring'],
    });
  });

  it('Cancel puts back what was saved, and leaving with changes asks first', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    drawPage();
    await screen.findByRole('checkbox', { name: 'Show my page' });
    fireEvent.click(tick('Show my page'));
    fireEvent.click(screen.getByRole('link', { name: 'Leads' }));
    expect(screen.getByText('Your changes to your page are not saved. If you leave now, they will be lost.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Stay here' }));
    expect(screen.queryByText('The Leads page')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(tick('Show my page').getAttribute('aria-checked')).toBe('false');
    // Nothing left to lose: the link goes at once.
    fireEvent.click(screen.getByRole('link', { name: 'Leads' }));
    expect(await screen.findByText('The Leads page')).toBeTruthy();
    expect(api.setGymPage).not.toHaveBeenCalled();
  });

  it('Leave this page leaves, and saves nothing', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    drawPage();
    await screen.findByRole('checkbox', { name: 'Show my page' });
    fireEvent.click(tick('Show my page'));
    fireEvent.click(screen.getByRole('link', { name: 'Leads' }));
    fireEvent.click(screen.getByRole('button', { name: 'Leave this page' }));
    expect(await screen.findByText('The Leads page')).toBeTruthy();
    expect(api.setGymPage).not.toHaveBeenCalled();
  });

  it('a manager sees the page and its link, and nothing to change: no Edit, no Save', async () => {
    const LOGO = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    api.getGymPage.mockResolvedValue({
      data: {
        page: {
          ...PAGE,
          shown: true,
          about: 'Open late.',
          facilities: ['showers'],
          ownFacilities: ['Boxing ring'],
          logo: { id: LOGO },
          photos: [{ id: A, width: 800, height: 600 }],
          mayChange: false,
          look: 'bold',
          colour: 'red',
        },
      },
    });
    drawPage({ privileges: ['members.confirm'] });
    await screen.findByText('Only the owner can change this page. You can copy its link.');
    expect(screen.getByText('Your page as visitors see it.')).toBeTruthy();
    expect(screen.queryAllByRole('button', { name: 'Edit' })).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /^Hide |^Move |Add section/ })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'Show my page' })).toBeNull();
    expect(screen.queryByRole('radiogroup', { name: 'Look' })).toBeNull();
    expect(screen.queryByRole('radiogroup', { name: 'Colour' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(screen.getByLabelText('Link to your page').value).toBe(`${window.location.origin}/gyms/canal-street-gym`);
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeTruthy();
    // The page itself, as saved.
    expect(frame().querySelector('.pg-in').className).toContain('pg-bold');
    expect(within(frame()).getAllByText('Open late.').length).toBeGreaterThan(0);
    expect(within(frame()).getByText('Boxing ring')).toBeTruthy();
    expect(within(frame()).getByRole('img', { name: 'Canal Street Gym logo' }).getAttribute('src')).toContain(`/page/logo/${LOGO}`);
  });

  it('a gym whose plan has ended sees its page and is told why it cannot change it', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, setUp: false } } });
    drawPage({ consoleReadOnly: true });
    await screen.findByText('This gym needs a plan before anything here can be changed.');
    expect(screen.queryByText('Only the owner can change this page. You can copy its link.')).toBeNull();
    // No first steps, no Edit, no Save.
    expect(screen.queryByTestId('page-setup')).toBeNull();
    expect(screen.queryAllByRole('button', { name: 'Edit' })).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });
});

describe('the first steps, for a page never saved', () => {
  const GOLD = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const STAFF = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  const LINES = [line(GOLD, 'Gold Monthly', { shown: false }), line(STAFF, 'Day pass', { price: '£10.00', amount: '£10.00', per: 'once', shown: false })];
  const NEW_PAGE = { ...PAGE, setUp: false, memberships: LINES };
  const heading = () => document.querySelector('.c-h1').textContent;
  const next = () => fireEvent.click(screen.getByRole('button', { name: 'Next' }));

  it('six steps, one at a time; Skip puts the step back; the page is shown at the end and nothing is sent until Save', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: NEW_PAGE } });
    api.setGymPage.mockImplementation((_gym, body) => Promise.resolve({ data: { page: { ...NEW_PAGE, ...body, setUp: true } } }));
    drawPage();
    await screen.findByText('Set up your page · Step 1 of 6');
    expect(heading()).toBe('Pick a look');
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    fireEvent.click(within(screen.getByTestId('page-setup')).getByRole('radio', { name: /^Bold/ }));
    next();

    expect(screen.getByText('Set up your page · Step 2 of 6')).toBeTruthy();
    expect(heading()).toBe('Add your logo');
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));

    expect(heading()).toBe('Tell people about you');
    fireEvent.change(screen.getByLabelText('About us'), { target: { value: 'Not this.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    // Skipped: what was typed in the step is put back. Back shows it so.
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(heading()).toBe('Tell people about you');
    expect(screen.getByLabelText('About us').value).toBe('');
    next();

    // What the app knows is filled in: every membership ticked.
    expect(heading()).toBe('Choose the memberships to show');
    expect(tick('Gold Monthly').getAttribute('aria-checked')).toBe('true');
    expect(tick('Day pass').getAttribute('aria-checked')).toBe('true');
    next();

    expect(heading()).toBe('Tick your facilities');
    fireEvent.click(tick('Showers'));
    next();

    expect(heading()).toBe('Add photos');
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'See my page' }));

    // The page, as visitors will see it, with the Edit bars; nothing sent yet.
    expect(screen.queryByTestId('page-setup')).toBeNull();
    expect(heading()).toBe('Your page');
    expect(frame().querySelector('.pg-in').className).toContain('pg-bold');
    expect(within(frame()).getAllByTestId('page-membership')).toHaveLength(2);
    expect(within(frame()).getByText('Showers')).toBeTruthy();
    expect(screen.getByText('Not saved yet. Press Save to set up your page.')).toBeTruthy();
    expect(api.setGymPage).not.toHaveBeenCalled();

    save();
    await screen.findByText('Saved. Your page is on.');
    expect(api.setGymPage).toHaveBeenCalledTimes(1);
    expect(api.setGymPage.mock.calls[0][1]).toEqual({
      shown: true,
      about: '',
      facilities: ['showers'],
      ownFacilities: [],
      shownMemberships: [GOLD, STAFF],
      look: 'bold',
      colour: 'orange',
    });
  });

  it('Skip to my page leaves the steps at once; leaving with what the steps filled in asks first', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: NEW_PAGE } });
    drawPage();
    await screen.findByText('Set up your page · Step 1 of 6');
    fireEvent.click(screen.getByRole('button', { name: 'Skip to my page' }));
    expect(heading()).toBe('Your page');
    expect(screen.getByTestId('page-frame')).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: 'Leads' }));
    expect(screen.getByText('Your changes to your page are not saved. If you leave now, they will be lost.')).toBeTruthy();
    expect(api.setGymPage).not.toHaveBeenCalled();
  });

  it('a page saved before opens straight on the page; a manager never sees the steps', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: { ...NEW_PAGE, setUp: true } } });
    drawPage();
    await screen.findByTestId('page-frame');
    expect(screen.queryByTestId('page-setup')).toBeNull();
    expect(screen.getByRole('button', { name: 'Save' }).disabled).toBe(true);
    cleanup();
    api.getGymPage.mockResolvedValue({ data: { page: { ...NEW_PAGE, mayChange: false } } });
    drawPage({ privileges: ['members.confirm'] });
    await screen.findByTestId('page-frame');
    expect(screen.queryByTestId('page-setup')).toBeNull();
  });
});

describe('the parts of the page that are not sections', () => {
  it('the opening hours it shows have a button to where they are set, which asks first once the page has changes not saved (23d)', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    drawPage();
    const hours = await open('hours');
    expect(within(hours).getByText("Your page shows your opening hours, and on a day you close, that day's closure note.")).toBeTruthy();
    const link = within(hours).getByRole('link', { name: 'Change opening hours' });
    expect(link.getAttribute('href')).toBe('/console/canal-street/settings#opening-hours');
    expect(link.getAttribute('target')).toBeNull();
    // With a change to the page not saved, the press asks before it leaves.
    fireEvent.click(tick('Show my page'));
    expect(within(hours).queryByRole('link', { name: 'Change opening hours' })).toBeNull();
    fireEvent.click(within(hours).getByRole('button', { name: 'Change opening hours' }));
    expect(screen.getByText("You'll leave this page, and what you typed here won't be saved.")).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Leave this page' }).getAttribute('href')).toBe('/console/canal-street/settings#opening-hours');
    fireEvent.click(screen.getByRole('button', { name: 'Stay here' }));
    expect(screen.queryByRole('link', { name: 'Leave this page' })).toBeNull();
    expect(api.setGymPage).not.toHaveBeenCalled();
  });

  it('somebody who cannot change the opening hours has no button to them', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    drawPage({ privileges: ['members.confirm', 'members.manage'] });
    const hours = await open('hours');
    expect(within(hours).getByText(/Your page shows your opening hours/)).toBeTruthy();
    expect(within(hours).getByText('The owner sets them in Settings.')).toBeTruthy();
    expect(within(hours).queryByRole('link', { name: /opening hours/ })).toBeNull();
  });

  it('the opening hours are drawn on the page from Settings; hours that cannot be read are left out, and it says so', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    api.getHours.mockResolvedValue({ data: { hours: HOURS } });
    drawPage();
    await within(await screen.findByTestId('page-frame')).findAllByText('Open 24 hours');
    expect(api.getHours).toHaveBeenCalledWith(GYM);
    cleanup();
    api.getHours.mockRejectedValue(new Error('offline'));
    drawPage();
    expect(await screen.findByText('Your opening hours could not be loaded, so they are left out here.')).toBeTruthy();
    expect(within(frame()).getByRole('heading', { level: 1, name: 'Canal Street Gym' })).toBeTruthy();
  });

  it('the code for a website shows the form alone, from Get in touch', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    drawPage();
    const contact = await open('contact');
    const code = within(contact).getByLabelText('Code for your website');
    expect(code.value).toContain(`src="${window.location.origin}/gyms/canal-street-gym?embed=1"`);
    expect(code.value).toContain('title="Get in touch with Canal Street Gym"');
  });

  it("the page's forms are checked as a visitor's are, and say nothing was sent", async () => {
    const GOLD = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const LINES = [line(GOLD, 'Gold Monthly')];
    api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, memberships: LINES } } });
    drawPage();
    const page = await screen.findByTestId('page-frame');
    fireEvent.change(within(page).getByLabelText('Name'), { target: { value: 'Asha Rao' } });
    fireEvent.change(within(page).getByLabelText('Email'), { target: { value: 'asha@example.com' } });
    fireEvent.click(within(page).getByRole('button', { name: 'Send' }));
    expect(within(page).getByText('This is a preview, so nothing was sent.')).toBeTruthy();
    fireEvent.click(within(page).getByRole('button', { name: 'Join' }));
    const join = within(page).getByTestId('join-box');
    fireEvent.change(within(join).getByLabelText('Name'), { target: { value: 'Asha Rao' } });
    fireEvent.change(within(join).getByLabelText('Email *'), { target: { value: 'asha@example.com' } });
    fireEvent.click(within(join).getByRole('button', { name: 'Join' }));
    expect(within(join).getByText('This is a preview, so nothing was sent.')).toBeTruthy();
    expect(api.setGymPage).not.toHaveBeenCalled();
  });
});

describe('the look and colour (Q3)', () => {
  const look = (name) => within(screen.getByRole('radiogroup', { name: 'Look' })).getByRole('radio', { name: new RegExp(`^${name}`) });
  const colour = (name) => within(screen.getByRole('radiogroup', { name: 'Colour' })).getByRole('radio', { name });

  it('a look and colour picked are drawn at once, wait for Save, are sent once with it, and a save of the words alone never sends them', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    api.setGymPage.mockImplementation((_gym, body) => Promise.resolve({ data: { page: { ...PAGE, ...body } } }));
    drawPage();
    await screen.findByRole('checkbox', { name: 'Show my page' });
    // A page never given a look shows the one it has: Clean, orange.
    expect(look('Clean').getAttribute('aria-checked')).toBe('true');
    expect(colour('Orange').getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText('Colour: Orange')).toBeTruthy();

    fireEvent.click(look('Big photo'));
    expect(frame().querySelector('.pg-in').className).toContain('pg-photo');
    fireEvent.click(look('Bold'));
    fireEvent.click(colour('Blue'));
    expect(look('Bold').getAttribute('aria-checked')).toBe('true');
    expect(frame().querySelector('.pg-in').className).toContain('pg-bold');
    expect(screen.getByText('Colour: Blue')).toBeTruthy();
    expect(screen.getByText('Not saved yet. Press Save to put your changes on your page.')).toBeTruthy();
    expect(api.setGymPage).not.toHaveBeenCalled();
    save();
    await screen.findByText('Saved. Your page is off.');
    expect(api.setGymPage).toHaveBeenCalledTimes(1);
    expect(api.setGymPage).toHaveBeenCalledWith(GYM, { shown: false, about: '', facilities: [], ownFacilities: [], look: 'bold', colour: 'blue' });

    const about = await open('about');
    fireEvent.change(within(about).getByLabelText('About us'), { target: { value: 'Open late.' } });
    save();
    await waitFor(() => expect(api.setGymPage).toHaveBeenCalledTimes(2));
    expect(api.setGymPage.mock.calls[1][1]).toEqual({ shown: false, about: 'Open late.', facilities: [], ownFacilities: [] });
  });

  it('Cancel puts back the saved look and colour', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, look: 'calm', colour: 'teal' } } });
    drawPage();
    await screen.findByRole('checkbox', { name: 'Show my page' });
    expect(look('Calm').getAttribute('aria-checked')).toBe('true');
    fireEvent.click(colour('Pink'));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(colour('Teal').getAttribute('aria-checked')).toBe('true');
    expect(api.setGymPage).not.toHaveBeenCalled();
  });

  it('the page is drawn at a phone’s width or a computer’s', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    drawPage();
    await screen.findByTestId('page-frame');
    expect(frame().dataset.size).toBe('computer');
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Screen' })).getByRole('radio', { name: 'Phone' }));
    expect(frame().dataset.size).toBe('phone');
  });
});

describe("the gym's own facilities", () => {
  it("are added to the same list, ticked; untick takes one off; the list's own words tick the list's facility", async () => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    drawPage();
    const box = await open('facilities');
    addOwn(box, '  Rooftop   track ');
    expect(tick('Rooftop track', box).getAttribute('aria-checked')).toBe('true');
    expect(within(box).getByLabelText('Add a facility').value).toBe('');
    // "showers" is the list's Showers: ticked there, not added twice.
    addOwn(box, 'showers');
    expect(tick('Showers', box).getAttribute('aria-checked')).toBe('true');
    expect(within(box).getAllByRole('checkbox', { name: /showers/i })).toHaveLength(1);
    // The same one again is not added twice.
    addOwn(box, 'rooftop track');
    expect(within(box).getAllByRole('checkbox', { name: /rooftop track/i })).toHaveLength(1);
    fireEvent.click(tick('Rooftop track', box));
    expect(within(box).queryByRole('checkbox', { name: 'Rooftop track' })).toBeNull();
    expect(api.setGymPage).not.toHaveBeenCalled();
  });

  it('stops at ten, and says how to add another', async () => {
    const ten = Array.from({ length: 10 }, (_, i) => `Own ${i + 1}`);
    api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, ownFacilities: ten } } });
    drawPage();
    const box = await open('facilities');
    addOwn(box, 'Eleventh');
    expect(within(box).getByRole('alert').textContent).toBe('You can add up to 10 of your own. Untick one to add another.');
    expect(within(box).queryByRole('checkbox', { name: 'Eleventh' })).toBeNull();
  });
});

describe('memberships on the page (Q1)', () => {
  const GOLD = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const TRIAL = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  const LINES = [line(GOLD, 'Gold Monthly'), line(TRIAL, '7-day trial', { ask: 'trial', free: true, price: 'Free', amount: 'Free', per: '7 days', shown: false })];
  const OWNER = { privileges: ['org.manage', 'members.confirm', 'memberships.manage'] };

  it('ticks are saved with Save, and only when they changed: a save of the words never sends them', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, memberships: LINES } } });
    api.setGymPage.mockImplementation((_gym, body) => Promise.resolve({ data: { page: { ...PAGE, ...body, memberships: LINES } } }));
    drawPage(OWNER);
    let box = await open('memberships');
    expect(tick('Gold Monthly', box).getAttribute('aria-checked')).toBe('true');
    expect(tick('7-day trial', box).getAttribute('aria-checked')).toBe('false');
    expect(within(box).getByText('£45.00 every month')).toBeTruthy();
    const about = await open('about');
    fireEvent.change(within(about).getByLabelText('About us'), { target: { value: 'Open late.' } });
    save();
    await screen.findByText('Saved. Your page is off.');
    expect(api.setGymPage.mock.calls[0][1]).not.toHaveProperty('shownMemberships');

    cleanup();
    api.setGymPage.mockClear();
    drawPage(OWNER);
    box = await open('memberships');
    fireEvent.click(tick('7-day trial', box));
    fireEvent.click(tick('Gold Monthly', box));
    expect(api.setGymPage).not.toHaveBeenCalled();
    save();
    await screen.findByText('Saved. Your page is off.');
    expect(api.setGymPage.mock.calls[0][1]).toEqual({ shown: false, about: '', facilities: [], ownFacilities: [], shownMemberships: [TRIAL] });
  });

  it('a line archived elsewhere: the save is refused in words, and the page keeps only lines that still exist', async () => {
    const changed = { response: { status: 409, data: { error: 'memberships_changed', message: 'Your price list was changed somewhere else. Check the memberships ticked and press Save again.' } } };
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, memberships: LINES } } }).mockResolvedValue({ data: { page: { ...PAGE, memberships: [LINES[0]] } } });
    api.setGymPage.mockRejectedValueOnce(Object.assign(new Error('409'), changed));
    drawPage(OWNER);
    const box = await open('memberships');
    fireEvent.click(tick('7-day trial', box));
    save();
    expect((await screen.findByRole('alert')).textContent).toBe('Your price list was changed somewhere else. Check the memberships ticked and press Save again.');
    await waitFor(() => expect(screen.queryByRole('checkbox', { name: '7-day trial' })).toBeNull());
    // Nothing left to save: the trial is gone, and Gold Monthly is as saved.
    expect(screen.getByRole('button', { name: 'Save' }).disabled).toBe(true);
  });

  it('no memberships yet: a button to the place to add them, for whoever may; a line saying who can, for whoever may not', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, memberships: [] } } });
    drawPage(OWNER);
    let box = await open('memberships');
    expect(within(box).getByText('You have no memberships yet.')).toBeTruthy();
    expect(within(box).getByRole('link', { name: 'Add memberships' }).getAttribute('href')).toBe('/console/canal-street/memberships');
    cleanup();
    drawPage({ privileges: ['members.confirm', 'org.manage'] });
    box = await open('memberships');
    expect(within(box).getByText('The owner can add them.')).toBeTruthy();
    expect(within(box).queryByRole('link', { name: 'Add memberships' })).toBeNull();
  });
});

describe('photos (20c-iv-b)', () => {
  const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const NEW = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const withPhotos = (ids, over = {}) => ({ ...PAGE, photos: ids.map((id) => ({ id, width: 800, height: 600, uploadKey: `key-${id}` })), ...over });
  const pick = (box, ...names) =>
    fireEvent.change(within(box).getByLabelText('Choose photos'), { target: { files: names.map((name) => new File(['x'], name, { type: 'image/jpeg' })) } });

  it('nothing is sent until Save; then the removed one goes, the new one is added, and the new main photo is put first', async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: withPhotos([A, B]) } });
    api.removeGymPagePhoto.mockResolvedValue({ data: { photos: [{ id: B, width: 800, height: 600 }] } });
    api.addGymPagePhoto.mockResolvedValue({ data: { photo: { id: NEW, width: 2000, height: 1500 } } });
    api.orderGymPagePhotos.mockResolvedValue({ data: { photos: [] } });
    drawPage();
    const box = await open('photos');
    expect(within(box).getByRole('img', { name: 'Photo 1 of 2, the main photo' }).getAttribute('src')).toContain(`/v1/orgs/${GYM}/page/photos/${A}`);
    expect(within(box).getByText('2 of 10 photos')).toBeTruthy();

    fireEvent.click(within(box).getByRole('button', { name: 'Remove photo 1' }));
    pick(box, 'front-desk.jpg');
    await within(box).findByText('Not saved');
    fireEvent.click(within(box).getByRole('button', { name: 'Make photo 2 the main photo' }));
    expect(within(box).getByRole('img', { name: 'Photo 1 of 2, the main photo' }).getAttribute('src')).toBe('blob:front-desk.jpg');
    expect(api.removeGymPagePhoto).not.toHaveBeenCalled();
    expect(api.addGymPagePhoto).not.toHaveBeenCalled();

    api.getGymPage.mockResolvedValueOnce({ data: { page: withPhotos([NEW, B]) } });
    save();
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
    drawPage();
    const box = await open('photos');
    pick(box, 'one.jpg', 'two.jpg');
    await within(box).findAllByText('Not saved');
    // The server keeps "one.jpg" under the key it was sent with.
    api.getGymPage.mockResolvedValueOnce({
      data: { page: { ...PAGE, photos: [...withPhotos([A]).photos, { id: NEW, width: 2000, height: 1500, uploadKey: 'key-one.jpg' }] } },
    });
    save();
    await screen.findByText('Your page has 10 photos, the most it can show. Remove one to add another.');
    expect(within(box).getAllByRole('img')).toHaveLength(3);
    expect(within(box).getAllByText('Not saved')).toHaveLength(1);
    expect(within(box).getByRole('img', { name: 'Photo 3 of 3' }).getAttribute('src')).toBe('blob:two.jpg');
  });

  it('a photo kept whose reply was lost is shown once, as saved, and never sent again (review L3)', async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: withPhotos([A]) } });
    // The server kept "one.jpg", and the phone's network lost its reply.
    api.addGymPagePhoto.mockRejectedValueOnce(new Error('Network Error'));
    drawPage();
    const box = await open('photos');
    pick(box, 'one.jpg', 'two.jpg');
    await within(box).findAllByText('Not saved');
    const kept = { id: NEW, width: 2000, height: 1500, uploadKey: 'key-one.jpg' };
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...withPhotos([A]), photos: [...withPhotos([A]).photos, kept] } } });
    save();
    await waitFor(() => expect(within(box).getAllByRole('img')).toHaveLength(3));
    expect(within(box).getAllByText('Not saved')).toHaveLength(1);
    expect(within(box).getByRole('img', { name: 'Photo 2 of 3' }).getAttribute('src')).toContain(`/page/photos/${NEW}`);
    expect(within(box).getByRole('img', { name: 'Photo 3 of 3' }).getAttribute('src')).toBe('blob:two.jpg');
    // Save again sends only the one not kept, under its own key.
    api.addGymPagePhoto.mockReset();
    api.addGymPagePhoto.mockResolvedValue({ data: { photo: { id: B, width: 2000, height: 1500, uploadKey: 'key-two.jpg' } } });
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, photos: [...withPhotos([A]).photos, kept, { id: B, width: 2000, height: 1500, uploadKey: 'key-two.jpg' }] } } });
    save();
    await screen.findByText('Saved. Your page is off.');
    expect(api.addGymPagePhoto).toHaveBeenCalledTimes(1);
    expect(api.addGymPagePhoto).toHaveBeenCalledWith(GYM, 'b64-two.jpg', 'key-two.jpg');
  });

  it('while photos are being made ready, nothing else on the page can be changed, Cancel included (review L7)', async () => {
    const { preparePagePhoto } = await import('./gymPagePhotos');
    let finish = () => undefined;
    preparePagePhoto.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ key: 'new-slow', uploadKey: 'key-slow', base64: 'b64-slow', preview: 'blob:slow' });
        }),
    );
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    drawPage();
    fireEvent.click(tick('Showers', await open('facilities')));
    const box = await open('photos');
    expect(within(box).getByText('No photos yet.')).toBeTruthy();
    pick(box, 'slow.jpg');
    await within(box).findByText('Getting photos ready…');
    expect(screen.getByRole('button', { name: 'Cancel' }).disabled).toBe(true);
    expect(tick('Show my page').disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Hide About us' }).disabled).toBe(true);
    finish();
    await within(box).findByText('Not saved');
    expect(screen.getByRole('button', { name: 'Cancel' }).disabled).toBe(false);
    // What was ticked before the photo is still ticked: nothing was undone behind the wait.
    expect(tick('Showers', await open('facilities')).getAttribute('aria-checked')).toBe('true');
  });

  it('says which photos could not be opened, and adds the rest', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    drawPage();
    const box = await open('photos');
    pick(box, 'IMG_2041.heic', 'squat-rack.jpg');
    expect((await within(box).findByRole('alert')).textContent).toBe("We couldn't open “IMG_2041.heic”. Choose a JPEG, PNG or WebP photo.");
    await waitFor(() => expect(within(box).getAllByRole('img')).toHaveLength(1));
  });

  it('every photo is shown whole, and a tap opens it full size, a new one before Save too (Kd, click-through)', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: withPhotos([A, B]) } });
    drawPage();
    const box = await open('photos');
    pick(box, 'front-desk.jpg');
    await within(box).findByText('Not saved');
    for (const img of within(box).getAllByRole('img')) {
      expect(img.className).toContain('object-contain');
      expect(img.className).not.toContain('object-cover');
    }
    fireEvent.click(within(box).getByRole('button', { name: 'Open photo 3 full size' }));
    const viewer = screen.getByRole('dialog', { name: 'Photo 3 of 3' });
    expect(within(viewer).getByRole('img').getAttribute('src')).toBe('blob:front-desk.jpg');
    fireEvent.click(within(viewer).getByRole('button', { name: 'Next photo' }));
    expect(within(screen.getByRole('dialog', { name: 'Photo 1 of 3' })).getByRole('img').getAttribute('src')).toContain(`/page/photos/${A}`);
    expect(document.activeElement.getAttribute('aria-label')).toBe('Close');
    fireEvent.keyDown(document.activeElement, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: /Photo/ })).toBeNull();
    expect(screen.queryByText('Your changes to your page are not saved. If you leave now, they will be lost.')).toBeNull();
    // Still on Your page, the box open, and nothing was sent.
    expect(screen.getByRole('region', { name: 'Edit Photos' })).toBeTruthy();
    expect(api.addGymPagePhoto).not.toHaveBeenCalled();
  });

  it('ten photos: Add photos cannot be pressed', async () => {
    const ten = Array.from({ length: 10 }, (_, i) => `00000000-0000-4000-8000-0000000000${String(i).padStart(2, '0')}`);
    api.getGymPage.mockResolvedValue({ data: { page: withPhotos(ten) } });
    drawPage();
    const box = await open('photos');
    expect(within(box).getByText('10 of 10 photos')).toBeTruthy();
    expect(within(box).getByRole('button', { name: 'Add photos' }).disabled).toBe(true);
  });
});

describe('the logo (Q2), at the top of the page', () => {
  const LOGO = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const NEXT = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  const pickLogo = (box, name, type = 'image/png') => fireEvent.change(within(box).getByLabelText('Choose a logo'), { target: { files: [new File(['x'], name, { type })] } });
  const logoImg = (box) => within(box).queryByRole('img', { name: 'Canal Street Gym logo' });

  it('no logo: the name in its place; a picked logo waits for Save, then is sent once and shown from the server', async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, logo: null } } });
    api.setGymPageLogo.mockResolvedValue({ data: { logo: { id: LOGO } } });
    drawPage();
    const box = await open('top');
    expect(within(box).getByText('No logo yet. Your page shows your name.')).toBeTruthy();
    expect(within(box).queryByRole('button', { name: 'Remove logo' })).toBeNull();

    pickLogo(box, 'harbour.png');
    await within(box).findByText('Not saved');
    expect(logoImg(box).getAttribute('src')).toBe('blob:harbour.png');
    // The page's own bar shows it before Save.
    expect(within(frame()).getAllByRole('img', { name: 'Canal Street Gym logo' }).map((img) => img.getAttribute('src'))).toContain('blob:harbour.png');
    expect(within(box).getByRole('button', { name: 'Change logo' })).toBeTruthy();
    expect(api.setGymPageLogo).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Save' }).disabled).toBe(false);

    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, logo: { id: LOGO } } } });
    save();
    await screen.findByText('Saved. Your page is off.');
    expect(api.setGymPageLogo).toHaveBeenCalledTimes(1);
    expect(api.setGymPageLogo).toHaveBeenCalledWith(GYM, 'b64-harbour.png');
    expect(api.setGymPage).not.toHaveBeenCalled();
    expect(api.removeGymPageLogo).not.toHaveBeenCalled();
    expect(within(box).queryByText('Not saved')).toBeNull();
    expect(logoImg(box).getAttribute('src')).toContain(`/v1/orgs/${GYM}/page/logo/${LOGO}`);
    expect(screen.getByRole('button', { name: 'Save' }).disabled).toBe(true);
  });

  it('Remove logo takes it off on Save, and the name shows in its place', async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, logo: { id: LOGO } } } });
    api.removeGymPageLogo.mockResolvedValue({ data: { logo: null } });
    drawPage();
    const box = await open('top');
    await waitFor(() => expect(logoImg(box)).toBeTruthy());
    fireEvent.click(within(box).getByRole('button', { name: 'Remove logo' }));
    expect(logoImg(box)).toBeNull();
    // The page still shows it until Save, so the box says what Save will do, never "No logo yet".
    expect(within(box).getByText('Not saved')).toBeTruthy();
    expect(within(box).getByText('Your logo will be removed when you save. Your page will then show your name.')).toBeTruthy();
    expect(within(box).queryByText('No logo yet. Your page shows your name.')).toBeNull();
    expect(api.removeGymPageLogo).not.toHaveBeenCalled();

    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, logo: null } } });
    save();
    await screen.findByText('Saved. Your page is off.');
    expect(api.removeGymPageLogo).toHaveBeenCalledWith(GYM);
    expect(api.setGymPageLogo).not.toHaveBeenCalled();
    expect(within(box).getByRole('button', { name: 'Choose logo' })).toBeTruthy();
    expect(within(box).queryByText('Not saved')).toBeNull();
    expect(within(box).getByText('No logo yet. Your page shows your name.')).toBeTruthy();
  });

  it('a new logo chosen over the saved one can be dropped for the saved one, the rest kept; Remove then removes the saved one', async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, logo: { id: LOGO } } } });
    drawPage();
    const about = await open('about');
    fireEvent.change(within(about).getByLabelText('About us'), { target: { value: 'Open early.' } });
    const box = await open('top');
    await waitFor(() => expect(logoImg(box)).toBeTruthy());
    // Nothing chosen yet: nothing to go back to.
    expect(within(box).queryByRole('button', { name: 'Keep the saved logo' })).toBeNull();
    pickLogo(box, 'harbour.png');
    await within(box).findByText('Not saved');
    expect(logoImg(box).getAttribute('src')).toBe('blob:harbour.png');

    fireEvent.click(within(box).getByRole('button', { name: 'Keep the saved logo' }));
    expect(logoImg(box).getAttribute('src')).toContain(`/page/logo/${LOGO}`);
    expect(within(box).queryByText('Not saved')).toBeNull();
    expect(within(box).queryByRole('button', { name: 'Keep the saved logo' })).toBeNull();
    expect(within(frame()).getAllByText('Open early.').length).toBeGreaterThan(0);

    fireEvent.click(within(box).getByRole('button', { name: 'Remove logo' }));
    expect(within(box).getByText('Your logo will be removed when you save. Your page will then show your name.')).toBeTruthy();
    api.setGymPage.mockImplementation((_gym, body) => Promise.resolve({ data: { page: { ...PAGE, ...body } } }));
    api.removeGymPageLogo.mockResolvedValue({ data: { logo: null } });
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, about: 'Open early.', logo: null } } });
    save();
    await screen.findByText('Saved. Your page is off.');
    expect(api.setGymPage).toHaveBeenCalledWith(GYM, expect.objectContaining({ about: 'Open early.' }));
    expect(api.removeGymPageLogo).toHaveBeenCalledWith(GYM);
    expect(api.setGymPageLogo).not.toHaveBeenCalled();
  });

  it('a new logo on a page with none has no Keep the saved logo: Remove drops the choice', async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, logo: null } } });
    drawPage();
    const box = await open('top');
    pickLogo(box, 'harbour.png');
    await within(box).findByText('Not saved');
    expect(within(box).queryByRole('button', { name: 'Keep the saved logo' })).toBeNull();
    fireEvent.click(within(box).getByRole('button', { name: 'Remove logo' }));
    expect(within(box).queryByText('Not saved')).toBeNull();
    expect(within(box).getByText('No logo yet. Your page shows your name.')).toBeTruthy();
  });

  it('a small logo says it may print blurry; a big one says nothing', async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, logo: null } } });
    drawPage();
    const box = await open('top');
    pickLogo(box, 'tiny.png');
    await within(box).findByText('This logo is small (160 × 40 pixels), so it may look blurry when printed. Use a bigger file if you have one.');
    pickLogo(box, 'big.png');
    await waitFor(() => expect(logoImg(box).getAttribute('src')).toBe('blob:big.png'));
    expect(within(box).queryByText(/may look blurry/)).toBeNull();
  });

  it('a saved logo too small to print sharply says so once it has loaded', async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, logo: { id: LOGO } } } });
    drawPage();
    const box = await open('top');
    await waitFor(() => expect(logoImg(box)).toBeTruthy());
    Object.defineProperty(logoImg(box), 'naturalWidth', { value: 120 });
    Object.defineProperty(logoImg(box), 'naturalHeight', { value: 120 });
    fireEvent.load(logoImg(box));
    await within(box).findByText('This logo is small (120 × 120 pixels), so it may look blurry when printed. Use a bigger file if you have one.');
  });

  it('a logo that cannot be used is named and said why; what was there stays', async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, logo: { id: LOGO } } } });
    drawPage();
    const box = await open('top');
    await waitFor(() => expect(logoImg(box)).toBeTruthy());
    pickLogo(box, 'logo.svg', 'image/svg+xml');
    await within(box).findByText('We couldn\'t open “logo.svg”. Choose a PNG, JPEG or WebP logo.');
    pickLogo(box, 'broken.png');
    await within(box).findByText('We couldn\'t open “broken.png”. Choose a PNG, JPEG or WebP logo.');
    expect(logoImg(box).getAttribute('src')).toContain(`/page/logo/${LOGO}`);
    expect(screen.getByRole('button', { name: 'Save' }).disabled).toBe(true);
  });

  it('a refused save says why and keeps the picked logo, to send again with the next Save', async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, logo: { id: LOGO } } } });
    api.setGymPageLogo
      .mockRejectedValueOnce({ response: { status: 400, data: { error: 'photo_damaged', message: "We couldn't read this logo. Choose another file, or save it again and choose it." } } })
      .mockResolvedValueOnce({ data: { logo: { id: NEXT } } });
    drawPage();
    const box = await open('top');
    await waitFor(() => expect(logoImg(box)).toBeTruthy());
    pickLogo(box, 'harbour.png');
    await within(box).findByText('Not saved');
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, logo: { id: LOGO } } } });
    save();
    await screen.findByText("We couldn't read this logo. Choose another file, or save it again and choose it.");
    expect(within(box).getByText('Not saved')).toBeTruthy();
    expect(logoImg(box).getAttribute('src')).toBe('blob:harbour.png');

    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, logo: { id: NEXT } } } });
    save();
    await screen.findByText('Saved. Your page is off.');
    expect(api.setGymPageLogo).toHaveBeenCalledTimes(2);
    expect(logoImg(box).getAttribute('src')).toContain(`/page/logo/${NEXT}`);
  });

  it("a tap on the logo opens it full size on the page's own light colour, a new one before Save too (Kd, click-through)", async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, logo: { id: LOGO } } } });
    drawPage();
    const box = await open('top');
    await waitFor(() => expect(logoImg(box)).toBeTruthy());
    expect(within(box).getByText(/Select your logo to see it full size./)).toBeTruthy();
    fireEvent.click(within(box).getByRole('button', { name: 'Open your logo full size' }));
    const big = screen.getByRole('dialog', { name: 'Canal Street Gym logo' });
    expect(within(big).getByText('Your logo')).toBeTruthy();
    const shown = within(big).getByRole('img', { name: 'Canal Street Gym logo' });
    expect(shown.getAttribute('src')).toContain(`/page/logo/${LOGO}`);
    // Never dark on dark: the light colour the page itself draws it on.
    expect(shown.parentElement.style.background).toBe('rgb(246, 245, 242)');
    expect(PUBLIC_PAGE_BACKGROUND).toBe('#F6F5F2');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Canal Street Gym logo' })).toBeNull();
    // The box is still open, the logo as it was.
    expect(screen.getByRole('region', { name: 'Edit Top of your page' })).toBeTruthy();

    pickLogo(box, 'harbour.png');
    await within(box).findByText('Not saved');
    fireEvent.click(within(box).getByRole('button', { name: 'Open your logo full size' }));
    expect(within(screen.getByRole('dialog', { name: 'Canal Street Gym logo' })).getByRole('img', { name: 'Canal Street Gym logo' }).getAttribute('src')).toBe('blob:harbour.png');
  });

  it('no logo: nothing to tap, and the line does not offer it', async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, logo: null } } });
    drawPage();
    const box = await open('top');
    expect(within(box).getByText('No logo yet. Your page shows your name.')).toBeTruthy();
    expect(within(box).queryByRole('button', { name: 'Open your logo full size' })).toBeNull();
    expect(within(box).queryByText(/Select your logo/)).toBeNull();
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
