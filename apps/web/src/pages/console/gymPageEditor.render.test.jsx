// Your website (ROADMAP Stage 2 item 29, Q3; 20c-iv-a to Q2 before it): the business's own website, built full screen a
// question at a time beside the website itself, then changed by pressing its parts; and what Leads shows of its form.
//
// THE WORST THING THIS SCREEN COULD DO: put a website online, or a change on it, that the business never published or
// saved; show visitors a part (or its photos) the business hid; or let staff who may not change it believe they have. So
// the first tests: nothing is sent until Publish or Save, and then exactly what is on screen; moving, hiding and showing a
// part again are sent only with Save, in the order on screen; a manager sees the website with nothing to change. (That a
// hidden part and its photos are never drawn for a visitor is gymPublicPage.render.test.jsx's first test; that the server
// never sends them, the api's.)
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { BrowserRouter, Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { COACH_WORDS, GYM_PAGE_SWITCHED_WORDS, SECTION_WORDS, leadSchema } from '@app/shared';
import { PUBLIC_PAGE_BACKGROUND } from '../gymPublicView';
import { linesOf, pickLine } from '../../test-pickers';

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
  updateOrg: vi.fn(),
  getWebsiteVisits: vi.fn(),
  getGymPayments: vi.fn(),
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
const ORG = { id: GYM, name: 'Canal Street Gym', slug: 'canal-street', city: 'Leeds', orgType: 'gym', privileges: ['org.manage', 'members.confirm'] };
// As the server sends it: a website saved before (`setUp`), not published, its parts in the first order.
const PAGE = { shown: false, headline: '', about: '', facilities: [], ownFacilities: [], photos: [], slug: 'canal-street-gym', mayChange: true, setUp: true };
/** A price line as the server sends it to staff (`gymPageMembershipChoiceSchema`). */
const line = (typeId, name, over = {}) => ({ typeId, name, description: null, ask: 'join', free: false, price: '£45.00 every month', amount: '£45.00', per: 'every month', details: [], shown: true, payOnline: false, ...over });
/** Square's state as `GET /payments` gives it. */
const SQUARE_ON = { state: 'connected', businessName: 'Canal Street', locationName: 'Main', locations: [], connectedAt: '2026-10-20T09:00:00.000Z', removedAt: null };
const payments = (over = {}) => ({ availability: 'square', country: 'GB', canConnect: true, squareReady: true, square: SQUARE_ON, terminals: null, needsAllow: false, allowFor: [], ...over });
const HOURS = { mode: 'open_24h', timezone: 'Europe/London', clockFormat: '24h', week: [], savedWeek: [], closures: [] };
/** What a Save of an unpublished website says, and of a live one. */
const SAVED_OFF = 'Saved. Your website is not published yet.';
/** A section's id as the browser makes it. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const SAVED_ON = 'Saved. Your website is live.';
const LEAVE_LINE = 'Your changes to your website are not saved. If you leave now, they will be lost.';

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
  api.getHours.mockResolvedValue({ data: { hours: null } });
  api.getWebsiteVisits.mockResolvedValue({ data: { visits: { from: '2026-11-20', to: '2026-12-19', rows: [] } } });
  api.getGymPayments.mockResolvedValue({ data: { payments: payments() } });
});
afterEach(() => cleanup());

/** Your website, as its address opens it, with a link to Leads beside it (the menu's, which the leave guard holds). */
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
const TITLES = {
  top: 'the top of your website',
  offer: 'special offer',
  about: 'about us',
  highlights: 'why choose us',
  memberships: 'memberships',
  facilities: 'facilities',
  // Inside a sentence a name in capitals stays so.
  faq: 'FAQ',
  hours: 'opening hours',
  contact: 'get in touch',
  classes: 'classes',
  coaches: 'trainers',
};
/** Press a part of the website; its own box, in the side panel. */
const open = async (part) => {
  fireEvent.click(await within(await screen.findByTestId('page-frame')).findByRole('button', { name: `Change ${TITLES[part]}` }));
  return screen.getByRole('group', { name: `Change ${TITLES[part]}` });
};
const press2 = (button) => fireEvent.click(button);
const press = (name) => press2(screen.getByRole('button', { name }));
/** `setGymPage` answering as the server does for the coaches (Q11): each comes back with its version, 1 when added and counted
 *  up when changed, and a Save sending a coach with another version than the one last answered is refused, as another
 *  window's change is. The rest of the page is the reply `{ ...start, ...body, ...after }`. */
const coachServer = (start, after = {}) => {
  let kept = start.coaches ?? [];
  const same = (a, b) => ['staffUserId', 'name', 'role', 'words', 'agreed'].every((key) => a[key] === b[key]);
  return (_gym, body) => {
    const sent = body.coaches;
    if (sent !== undefined) {
      const stale = sent.some((c) => (kept.find((k) => k.id === c.id)?.version ?? null) !== c.version);
      if (stale) return Promise.reject(Object.assign(new Error('409'), { response: { status: 409, data: { error: 'coaches_changed', message: COACH_WORDS.changed } } }));
      kept = sent.map((c) => {
        const was = kept.find((k) => k.id === c.id);
        return { ...c, version: was === undefined ? 1 : same(was, c) ? was.version : was.version + 1, onStaff: true };
      });
    }
    return Promise.resolve({ data: { page: { ...start, ...body, ...after, coaches: kept } } });
  };
};
/** Save, for a website not published: it stays unpublished. */
const save = () => press('Save for later');
const addOwn = (box, text) => {
  fireEvent.change(within(box).getByLabelText('Add a facility'), { target: { value: text } });
  fireEvent.click(within(box).getByRole('button', { name: 'Add' }));
};

describe('the worst thing: a website or a change put online that was never published or saved', () => {
  const FULL = { ...PAGE, about: 'Open late.', facilities: ['showers'], parts: ['about', 'memberships', 'facilities', 'hours'] };

  it('nothing is sent until Publish, and Publish sends exactly what is on screen, switched on', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    api.setGymPage.mockImplementation((_gym, body) => Promise.resolve({ data: { page: { ...PAGE, ...body } } }));
    drawPage();
    await screen.findByText('Not published yet. Press Publish to put it online.');
    expect(screen.getByText('Not published')).toBeTruthy();
    const about = await open('about');
    fireEvent.change(within(about).getByLabelText('About us'), { target: { value: '  Open late.  ' } });
    // The website follows what is typed, before anything is sent.
    expect(within(frame()).getAllByText('Open late.').length).toBeGreaterThan(0);
    const facilities = await open('facilities');
    // One box at a time.
    expect(screen.queryByRole('group', { name: 'Change about us' })).toBeNull();
    fireEvent.click(tick('Showers', facilities));
    fireEvent.click(tick('Free weights', facilities));
    addOwn(facilities, 'Boxing ring');
    expect(api.setGymPage).not.toHaveBeenCalled();
    expect(screen.getByText('Not published yet. Press Publish to put your website online.')).toBeTruthy();

    press('Publish');
    await screen.findByText('Published. Your website is live.');
    expect(api.setGymPage).toHaveBeenCalledTimes(1);
    expect(api.setGymPage).toHaveBeenCalledWith(GYM, {
      shown: true,
      shownWas: false,
      headline: '',
      about: 'Open late.',
      facilities: ['free_weights', 'showers'],
      ownFacilities: ['Boxing ring'],
    });
    expect(screen.getByText('Live')).toBeTruthy();
  });

  it('Save for later keeps it unpublished; a live website saves with Save changes and goes offline only when asked twice', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    api.setGymPage.mockImplementation((_gym, body) => Promise.resolve({ data: { page: { ...PAGE, ...body } } }));
    drawPage();
    const about = await open('about');
    fireEvent.change(within(about).getByLabelText('About us'), { target: { value: 'Open late.' } });
    save();
    await screen.findByText(SAVED_OFF);
    expect(api.setGymPage.mock.calls[0][1]).toMatchObject({ shown: false, about: 'Open late.' });
    cleanup();

    api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, shown: true, about: 'Open late.' } } });
    api.setGymPage.mockClear();
    drawPage();
    await screen.findByText('Your website is live.');
    expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull();
    fireEvent.change(within(await open('about')).getByLabelText('About us'), { target: { value: 'Open early.' } });
    expect(screen.queryByRole('button', { name: 'Take offline' })).toBeNull();
    press('Save changes');
    await screen.findByText(SAVED_ON);
    expect(api.setGymPage.mock.calls[0][1]).toMatchObject({ shown: true, about: 'Open early.' });

    press('Take offline');
    expect(screen.getByRole('alertdialog', { name: 'Take your website offline?' })).toBeTruthy();
    press('Keep it live');
    expect(api.setGymPage).toHaveBeenCalledTimes(1);
    press('Take offline');
    fireEvent.click(within(screen.getByRole('alertdialog', { name: 'Take your website offline?' })).getByRole('button', { name: 'Take offline' }));
    await screen.findByText('Your website is offline. Its link now shows that the page isn’t available.');
    expect(api.setGymPage.mock.calls[1][1]).toMatchObject({ shown: false, about: 'Open early.' });
  });

  it('moving, hiding and showing a part again are drawn at once and sent only with Save, in the order on screen', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: FULL } });
    api.setGymPage.mockImplementation((_gym, body) => Promise.resolve({ data: { page: { ...FULL, ...body } } }));
    drawPage();
    await waitFor(() => expect(drawnParts()).toEqual(['offer', 'top', 'about', 'memberships', 'facilities', 'hours', 'contact']));
    // In the menu and in the foot's quick links.
    expect(within(frame()).getAllByRole('link', { name: 'About us' })).toHaveLength(2);

    await open('facilities');
    press('Move up');
    await open('about');
    press('Hide this part');
    expect(drawnParts()).toEqual(['offer', 'top', 'facilities', 'memberships', 'hours', 'contact']);
    // A hidden part leaves the website and its menu, its words still kept, and the panel offers it back.
    expect(within(frame()).queryAllByText('Open late.')).toHaveLength(0);
    expect(within(frame()).queryByRole('link', { name: 'About us' })).toBeNull();
    press('Show About us');
    expect(drawnParts()).toEqual(['offer', 'top', 'facilities', 'memberships', 'about', 'hours', 'contact']);
    expect(api.setGymPage).not.toHaveBeenCalled();

    save();
    await screen.findByText(SAVED_OFF);
    expect(api.setGymPage).toHaveBeenCalledTimes(1);
    expect(api.setGymPage).toHaveBeenCalledWith(GYM, {
      shown: false,
      shownWas: false,
      headline: '',
      about: 'Open late.',
      facilities: ['showers'],
      ownFacilities: [],
      parts: ['facilities', 'memberships', 'about', 'hours'],
    });
  });

  it('the first part cannot go up nor the last down; Cancel changes puts the saved order back', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: FULL } });
    drawPage();
    await open('about');
    expect(screen.getByRole('button', { name: 'Move up' }).disabled).toBe(true);
    press('Move down');
    await open('hours');
    expect(screen.getByRole('button', { name: 'Move down' }).disabled).toBe(true);
    press('Hide this part');
    press('Cancel changes');
    expect(drawnParts()).toEqual(['offer', 'top', 'about', 'memberships', 'facilities', 'hours', 'contact']);
    expect(api.setGymPage).not.toHaveBeenCalled();
  });

  it('leaving with changes asks first; Leave without saving leaves and saves nothing', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    drawPage();
    fireEvent.change(within(await open('about')).getByLabelText('About us'), { target: { value: 'Open late.' } });
    fireEvent.click(screen.getByRole('link', { name: 'Leads' }));
    expect(screen.getByText(LEAVE_LINE)).toBeTruthy();
    press('Stay here');
    expect(screen.queryByText('The Leads page')).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: 'Leads' }));
    press('Leave without saving');
    expect(await screen.findByText('The Leads page')).toBeTruthy();
    expect(api.setGymPage).not.toHaveBeenCalled();
  });

  it('Cancel changes puts back what was saved; with nothing left to lose, a link goes at once', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    drawPage();
    fireEvent.change(within(await open('about')).getByLabelText('About us'), { target: { value: 'Open late.' } });
    press('Cancel changes');
    expect(screen.getByLabelText('About us').value).toBe('');
    fireEvent.click(screen.getByRole('link', { name: 'Leads' }));
    expect(await screen.findByText('The Leads page')).toBeTruthy();
    expect(api.setGymPage).not.toHaveBeenCalled();
  });

  it('a manager sees the website and its link, and nothing to change: no Change, no Publish', async () => {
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
          photos: [{ id: A, width: 800, height: 600, place: 'main', uploadKey: `key-${A}` }],
          mayChange: false,
          look: 'bold',
          colour: 'red',
        },
      },
    });
    drawPage({ privileges: ['members.confirm'] });
    await screen.findByText('Only the owner can change your website. You can copy its link.');
    expect(screen.queryAllByRole('button', { name: /^Change / })).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /^Move |^Hide |^Publish|^Save|^Take offline/ })).toBeNull();
    expect(screen.queryByRole('radiogroup', { name: 'Look' })).toBeNull();
    expect(screen.queryByRole('radiogroup', { name: 'Colour' })).toBeNull();
    expect(screen.queryByTestId('page-setup')).toBeNull();
    // The link to copy carries its word, so its visits are counted as Your link's (Q5).
    expect(screen.getByLabelText('Link to your website').value).toBe(`${window.location.origin}/gyms/canal-street-gym?from=link`);
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeTruthy();
    // The contact form's code, to copy, as the old panel gave everyone who could open it (round one, L9).
    expect(screen.getByLabelText('Code for another website').value).toContain('canal-street-gym');
    expect(screen.getByRole('button', { name: 'Copy code' })).toBeTruthy();
    // The website itself, as saved.
    expect(frame().querySelector('.pg-in').className).toContain('pg-bold');
    expect(within(frame()).getAllByText('Open late.').length).toBeGreaterThan(0);
    expect(within(frame()).getByText('Boxing ring')).toBeTruthy();
    expect(within(frame()).getByRole('img', { name: 'Canal Street Gym logo' }).getAttribute('src')).toContain(`/page/logo/${LOGO}`);
  });

  it('a gym whose plan has ended sees its website and is told why it cannot change it', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, setUp: false } } });
    drawPage({ consoleReadOnly: true });
    await screen.findByText('This gym needs a plan before anything here can be changed.');
    expect(screen.queryByText('Only the owner can change your website. You can copy its link.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Copy code' })).toBeTruthy();
    // No questions, no Change, no Publish.
    expect(screen.queryByTestId('page-setup')).toBeNull();
    expect(screen.queryAllByRole('button', { name: /^Change / })).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull();
  });
});

describe('how people reach you (Q9-a): nothing shown until it is ticked, and a link kept only as the service\'s own', () => {
  // A personal trainer's own home, mobile and email, kept in Settings for the emails and the members' app; and the mobile as
  // the server reads it for WhatsApp's link, with the business's country.
  const CONTACT = { address: '14 Elm Grove, Leeds LS6 2AB', phone: '07700 900123', email: 'sam.trainer@gmail.com', whatsapp: '447700900123' };
  const NONE = { address: false, phone: false, whatsapp: false, email: false };
  const NO_LINKS = { instagram: null, facebook: null, tiktok: null, youtube: null, website: null };
  const SITE = { ...PAGE, contact: CONTACT, reach: NONE, links: NO_LINKS };
  const heading = () => document.querySelector('.c-h1').textContent;
  const shows = () => screen.getAllByRole('checkbox', { name: 'Show on your website' });
  const whatsapp = () => tick('This number is on WhatsApp');
  const sent = (over = {}) => ({ shown: false, shownWas: false, headline: '', about: '', facilities: [], ownFacilities: [], ...over });
  const answering = (page) => {
    api.getGymPage.mockResolvedValue({ data: { page } });
    api.setGymPage.mockImplementation((_gym, body) => Promise.resolve({ data: { page: { ...page, ...body, setUp: true } } }));
  };

  it('the worst thing: the question opens with every tick off and Settings\' details in their boxes, and Next shows and sends none of them', async () => {
    answering({ ...SITE, setUp: false });
    drawPage();
    await screen.findByRole('button', { name: 'Start' });
    press('Start');
    while (heading() !== 'Contact details') press('Skip');
    expect(screen.getByText('Question 13 of 14')).toBeTruthy();
    const asked = within(screen.getByTestId('page-setup'));
    expect([asked.getByLabelText('Address').value, asked.getByLabelText('Phone').value, asked.getByLabelText('Email').value]).toEqual([CONTACT.address, CONTACT.phone, CONTACT.email]);
    expect(shows().map((box) => box.getAttribute('aria-checked'))).toEqual(['false', 'false', 'false']);
    expect(whatsapp().getAttribute('aria-checked')).toBe('false');
    for (const detail of Object.values(CONTACT)) expect(frame().textContent).not.toContain(detail);
    press('Next');
    press('View my website');
    for (const detail of Object.values(CONTACT)) expect(frame().textContent).not.toContain(detail);
    press('Publish');
    await screen.findByText('Published. Your website is live.');
    expect(api.setGymPage.mock.calls[0][1]).toEqual(sent({ shown: true }));
    expect(api.updateOrg).not.toHaveBeenCalled();
  });

  it('a tick shows its own detail on the website at once, and only that one; WhatsApp goes with the phone; Save sends the ticks', async () => {
    answering(SITE);
    drawPage();
    const box = await open('contact');
    fireEvent.click(shows()[1]);
    // Each detail twice, read from one list: in Get in touch and in the foot of the page.
    expect(within(frame()).getAllByLabelText('Call 07700 900123')).toHaveLength(2);
    expect(frame().textContent).not.toContain(CONTACT.address);
    expect(frame().textContent).not.toContain(CONTACT.email);
    expect(within(frame()).queryByLabelText('Chat on WhatsApp')).toBeNull();
    fireEvent.click(whatsapp());
    expect(within(frame()).getAllByLabelText('Chat on WhatsApp')).toHaveLength(2);
    // The phone hidden hides WhatsApp with it: its link carries the number.
    fireEvent.click(shows()[1]);
    expect(whatsapp().getAttribute('aria-checked')).toBe('false');
    expect(within(frame()).queryByLabelText('Chat on WhatsApp')).toBeNull();
    // WhatsApp ticked on its own shows the phone too, so nothing is shown that is not said.
    fireEvent.click(whatsapp());
    expect(shows()[1].getAttribute('aria-checked')).toBe('true');
    fireEvent.click(shows()[0]);
    expect(within(frame()).getAllByLabelText(`Get directions to ${CONTACT.address}`)).toHaveLength(2);
    // In the console nothing on the website opens: the words are drawn, with no link.
    expect(frame().querySelector('a[href^="tel:"], a[href*="wa.me"], a[href*="google.com/maps"]')).toBeNull();
    expect(within(box).getByText('Your business phone in Settings. Members also press it in the app to call you.')).toBeTruthy();
    save();
    await screen.findByText(SAVED_OFF);
    expect(api.setGymPage.mock.calls[0][1]).toEqual(sent({ reach: { address: true, phone: true, whatsapp: true, email: false } }));
  });

  it('a number the server cannot read for WhatsApp gets no button on the preview, as visitors get none, and the tick says what to do', async () => {
    const DESK = { ...CONTACT, phone: '0113 496 0000', whatsapp: null };
    answering({ ...SITE, contact: DESK, reach: { address: false, phone: true, whatsapp: true, email: false } });
    drawPage();
    const box = await open('contact');
    expect(within(frame()).getAllByLabelText('Call 0113 496 0000')).toHaveLength(2);
    expect(within(frame()).queryByLabelText('Chat on WhatsApp')).toBeNull();
    expect(whatsapp().textContent).toContain("Your website can't show a WhatsApp button for this number. Write it with its country code, starting with +.");
    // Written with its country code, the button is drawn, and the tick says what it does.
    fireEvent.change(within(box).getByLabelText('Phone'), { target: { value: '+44 113 496 0000' } });
    expect(within(frame()).getAllByLabelText('Chat on WhatsApp')).toHaveLength(2);
    expect(whatsapp().textContent).toContain('Your website shows a WhatsApp button that opens a chat with this number.');
  });

  it('the Website box says what it will link to when it leaves out the part after a "?"', async () => {
    answering(SITE);
    drawPage();
    const box = await open('contact');
    fireEvent.change(within(box).getByLabelText('Website'), { target: { value: 'ironhouse.co.uk/?page_id=12' } });
    expect(within(box).getByText('Your website will link to https://ironhouse.co.uk/, without the part after the ?.')).toBeTruthy();
    expect(within(box).getByLabelText('Website').getAttribute('aria-describedby')).toBe('reach-website-note');
    fireEvent.change(within(box).getByLabelText('Website'), { target: { value: 'ironhouse.co.uk/classes' } });
    expect(within(box).queryByText(/without the part after the \?/)).toBeNull();
  });

  it('emptying a detail unticks it, and a detail with nothing typed cannot be ticked', async () => {
    answering({ ...SITE, reach: { address: true, phone: true, whatsapp: true, email: true } });
    drawPage();
    const box = await open('contact');
    fireEvent.change(within(box).getByLabelText('Phone'), { target: { value: '  ' } });
    expect(shows()[1].getAttribute('aria-checked')).toBe('false');
    expect(shows()[1].disabled).toBe(true);
    expect(whatsapp().getAttribute('aria-checked')).toBe('false');
    expect(whatsapp().disabled).toBe(true);
    expect(shows()[0].getAttribute('aria-checked')).toBe('true');
  });

  it('a link that is not the service\'s own says why under its box and holds Save, with a button back to the box; put right, it is saved as typed', async () => {
    answering(SITE);
    drawPage();
    let box = await open('contact');
    fireEvent.change(within(box).getByLabelText('Instagram'), { target: { value: 'https://instagram.com.free-gift.io/ironhouse' } });
    expect(within(box).getByText("This isn't an Instagram link. On Instagram, open your profile, press Share profile, then Copy link, and paste it here.")).toBeTruthy();
    expect(within(box).getByLabelText('Instagram').getAttribute('aria-invalid')).toBe('true');
    expect(frame().textContent).not.toContain('Instagram');
    expect(screen.getByText('Your website can\u2019t be saved until a box in Get in touch is fixed.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save for later' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Publish' }).disabled).toBe(true);
    // Back on the whole website, the bar's button opens the box that needs it.
    press('All of your website');
    press('Open Get in touch');
    box = screen.getByRole('group', { name: 'Change get in touch' });
    fireEvent.change(within(box).getByLabelText('Instagram'), { target: { value: '@ironhouse' } });
    fireEvent.change(within(box).getByLabelText('Website'), { target: { value: 'bit.ly/3xYzAbC' } });
    expect(within(box).getByText("Paste your website's full address, not a short link.")).toBeTruthy();
    fireEvent.change(within(box).getByLabelText('Website'), { target: { value: 'ironhouse.co.uk' } });
    expect(within(frame()).getAllByText('Instagram').length).toBeGreaterThan(0);
    expect(within(frame()).getAllByText('Website').length).toBeGreaterThan(0);
    expect(frame().querySelector('a[href*="instagram.com"]')).toBeNull();
    save();
    await screen.findByText(SAVED_OFF);
    expect(api.setGymPage.mock.calls[0][1]).toEqual(sent({ links: { instagram: '@ironhouse', facebook: '', tiktok: '', youtube: '', website: 'ironhouse.co.uk' } }));
  });

  it('a detail typed here is saved through Settings\' own save first; refused there, the website is not saved and the typed detail stays', async () => {
    answering({ ...SITE, contact: { address: '', phone: '', email: '' } });
    drawPage();
    const box = await open('contact');
    fireEvent.change(within(box).getByLabelText('Phone'), { target: { value: 'call me' } });
    expect(within(box).getByText('Check the phone number. Use digits, with spaces or a + at the start if you like.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save for later' }).disabled).toBe(true);
    fireEvent.change(within(box).getByLabelText('Phone'), { target: { value: '0113 496 0000' } });
    fireEvent.click(shows()[1]);
    // Settings refuses it (the server's own check): nothing of the website is saved, and the number stays to put right.
    api.updateOrg.mockRejectedValueOnce({ response: { status: 400, data: { code: 'two_contact_phones', message: 'Add one phone number only. Members press it to call you.' } } });
    save();
    await screen.findByText('Add one phone number only. Members press it to call you.');
    expect(api.setGymPage).not.toHaveBeenCalled();
    expect(within(screen.getByRole('group', { name: 'Change get in touch' })).getByLabelText('Phone').value).toBe('0113 496 0000');
    // Taken: Settings first, then the website with its tick.
    api.updateOrg.mockResolvedValueOnce({ data: { contactPhone: '0113 496 0000' } });
    api.getGymPage.mockResolvedValue({ data: { page: { ...SITE, contact: { address: '', phone: '0113 496 0000', email: '' }, reach: { ...NONE, phone: true } } } });
    save();
    await screen.findByText(SAVED_OFF);
    expect(api.updateOrg).toHaveBeenLastCalledWith(GYM, { contactPhone: '0113 496 0000' });
    expect(api.updateOrg.mock.invocationCallOrder.at(-1)).toBeLessThan(api.setGymPage.mock.invocationCallOrder[0]);
    expect(api.setGymPage.mock.calls[0][1]).toEqual(sent({ reach: { ...NONE, phone: true } }));
    expect(within(screen.getByRole('group', { name: 'Change get in touch' })).getByLabelText('Phone').value).toBe('0113 496 0000');
  });
});

describe('the questions, for a website never saved (Kd, 2026-12-09: one question at a time, the website beside them)', () => {
  const GOLD = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const STAFF = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  const LINES = [line(GOLD, 'Gold Monthly', { shown: false }), line(STAFF, 'Day pass', { price: '£10.00', amount: '£10.00', per: 'once', shown: false })];
  // A member of staff to put on the website, and a class they coach (Q11).
  const SAM_USER = '77777777-7777-4777-8777-777777777777';
  const SPIN = { day: '2027-01-11', startMinute: 1080, minutes: 45, name: 'Spin', cancelled: false, online: false, coachUserId: SAM_USER };
  const TIMETABLE = { today: '2027-01-11', clockFormat: '24h', cutDays: [], kinds: [], classes: [SPIN] };
  const NEW_PAGE = { ...PAGE, setUp: false, memberships: LINES, staff: [{ userId: SAM_USER, name: 'Samira Okafor' }], timetable: TIMETABLE };
  const heading = () => document.querySelector('.c-h1').textContent;
  const next = () => press('Next');
  const pickIn = (label, ...names) => fireEvent.change(screen.getByLabelText(label), { target: { files: names.map((name) => new File(['x'], name, { type: 'image/jpeg' })) } });

  it('fourteen questions, one at a time, each skippable; the website is shown at the end and nothing is sent until Publish', async () => {
    // After Publish the server has it live, and its photos.
    api.getGymPage.mockResolvedValueOnce({ data: { page: NEW_PAGE } }).mockResolvedValue({ data: { page: { ...NEW_PAGE, setUp: true, shown: true } } });
    api.setGymPage.mockImplementation(coachServer(NEW_PAGE, { setUp: true }));
    api.addGymPagePhoto.mockImplementation((_gym, _b64, uploadKey, place) => Promise.resolve({ data: { photo: { id: '99999999-9999-4999-8999-999999999999', width: 800, height: 600, place, uploadKey } } }));
    drawPage();
    await screen.findByText("Let's build your website");
    press('Start');

    // 1. The headline: the business's own kind's first idea is in the box, its town filled in.
    expect(screen.getByText('Question 1 of 14')).toBeTruthy();
    expect(heading()).toBe('Your headline');
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    expect(screen.getByLabelText('Headline').value).toBe('A fully equipped gym in Leeds');
    expect(within(frame()).getByRole('heading', { level: 1 }).textContent).toBe('A fully equipped gym in Leeds');
    fireEvent.click(screen.getByRole('button', { name: 'Your space for strength and fitness in Leeds' }));
    expect(within(frame()).getByRole('heading', { level: 1 }).textContent).toBe('Your space for strength and fitness in Leeds');
    next();

    // 2. The logo, skipped.
    expect(heading()).toBe('Your logo');
    press('Skip');

    // 3. The big photo: one picked.
    expect(heading()).toBe('The big photo at the top');
    pickIn('Choose the big photo', 'floor.jpg');
    await screen.findByText('Not saved');
    next();

    // 4. About us: typed, a photo added, then skipped: both put back as they were when the question began.
    expect(heading()).toBe('About us');
    expect(screen.getByLabelText('About us').value).toMatch(/^We provide a well-equipped training environment in Leeds/);
    fireEvent.change(screen.getByLabelText('About us'), { target: { value: 'Not this.' } });
    pickIn('Choose photos for About us', 'team.jpg');
    await waitFor(() => expect(within(frame()).queryByRole('img', { name: /About us, photo 1 of 1/ })).toBeTruthy());
    press('Skip');
    // Skipped: the website has no About us words of the suggestion's either (round one, H2).
    expect(within(frame()).queryByText(/^We provide a well-equipped training environment/)).toBeNull();
    press('Back');
    // Opened again, it is offered again, and kept this time with Next.
    expect(heading()).toBe('About us');
    expect(screen.getByLabelText('About us').value).toMatch(/^We provide a well-equipped training environment in Leeds/);
    expect(within(frame()).queryByRole('img', { name: /About us, photo/ })).toBeNull();
    // The big photo picked before it stays.
    expect(within(frame()).getByRole('button', { name: /^Open The big photo at the top full size/ })).toBeTruthy();
    next();

    // 5. Why choose us: nothing added until an idea is pressed; one with a blank waits for it to be filled in.
    expect(heading()).toBe('Why choose us');
    expect(screen.queryByLabelText('Title of highlight 1')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Strength equipment/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Extended access/ }));
    expect(screen.getByRole('button', { name: /^Extended access/ }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Fill in the words in square brackets, or take them out.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Next' }).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Line under highlight 2'), { target: { value: 'Open 5am to 11pm, every day' } });
    expect(screen.getByRole('button', { name: 'Next' }).disabled).toBe(false);
    expect(within(frame()).getByText('Open 5am to 11pm, every day')).toBeTruthy();
    next();

    // 6. What the app knows is filled in: every membership ticked.
    expect(heading()).toBe('Your memberships');
    expect(tick('Gold Monthly').getAttribute('aria-checked')).toBe('true');
    expect(tick('Day pass').getAttribute('aria-checked')).toBe('true');
    next();

    // 7. A special offer: none until added; its title shows in the band at the top.
    expect(heading()).toBe('A special offer');
    expect(within(frame()).getByText('No special offer. Visitors don’t see this until you add one.')).toBeTruthy();
    press('Add an offer');
    expect(within(frame()).getByText('Your offer shows here once it has a title.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Title of the offer'), { target: { value: 'No joining fee this month' } });
    expect(within(frame()).getByText('No joining fee this month')).toBeTruthy();
    next();

    // 8. Classes (Q11): nothing to type; the next seven days from Classes are on the website already, the class's trainer
    // not named while they are not shown.
    expect(heading()).toBe('Your classes');
    expect(tick('Show your classes on your website').getAttribute('aria-checked')).toBe('true');
    expect(within(frame()).getByText('Spin', { selector: 'b' })).toBeTruthy();
    expect(within(frame()).queryByText(/Samira|Sam O\./)).toBeNull();
    next();

    // 9. Facilities, with a photo of them.
    expect(heading()).toBe('Your facilities');
    fireEvent.click(tick('Showers'));
    pickIn('Choose photos for Facilities', 'showers.jpg');
    await waitFor(() => expect(within(frame()).getByRole('img', { name: 'Facilities, photo 1 of 1' })).toBeTruthy());
    next();

    // 10. Trainers (Q11): one picked from the staff, named as the website will show them, with a photo: drawn at once, marked as not
    // on the website yet, and not named on the timetable, until it is ticked that they agreed.
    expect(heading()).toBe('Your trainers');
    press('Add a trainer');
    pickLine('Who this trainer is', 'Samira Okafor');
    expect(screen.getByLabelText('Name of Samira Okafor').value).toBe('Samira Okafor');
    fireEvent.change(screen.getByLabelText('Name of Samira Okafor'), { target: { value: 'Sam O.' } });
    pickIn('Choose a photo of Sam O.', 'sam.jpg');
    await waitFor(() => expect(screen.getByRole('img', { name: 'The photo of Sam O.' })).toBeTruthy());
    expect(within(frame()).getByRole('heading', { level: 3, name: 'Sam O.' })).toBeTruthy();
    expect(within(frame()).getByText('Not shown')).toBeTruthy();
    expect(within(frame()).queryByText(/with Sam O\.|Samira/)).toBeNull();
    fireEvent.click(tick('Sam O. agreed to be on our website'));
    expect(within(frame()).queryByText('Not shown')).toBeNull();
    expect(within(frame()).getByRole('heading', { level: 3, name: 'Sam O.' })).toBeTruthy();
    expect(within(frame()).getByRole('img', { name: 'Sam O.' }).getAttribute('src')).toBe('blob:sam.jpg');
    expect(within(frame()).getByText(/with Sam O\./)).toBeTruthy();
    expect(within(frame()).queryByText(/Samira/)).toBeNull();
    next();

    // 11. FAQ, skipped.
    expect(heading()).toBe('FAQ');
    press('Skip');

    // 12. Sections of your own (Q10): one with no title holds Next and is removed, asked first; one added from an idea, with
    // its words and a photo of it, is drawn on the website at once.
    expect(heading()).toBe('Sections of your own');
    press('Add a section');
    expect(screen.getByText('Give this section a title, or remove it.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Next' }).disabled).toBe(true);
    press('Remove this section');
    expect(screen.getByText('Its words and photos are deleted for good when you save. Hiding it instead keeps them for later.')).toBeTruthy();
    press('Remove section');
    expect(screen.getByRole('button', { name: 'Next' }).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Kids classes' }));
    expect(screen.getByRole('button', { name: 'Kids classes' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.change(screen.getByLabelText('What it says about Kids classes'), { target: { value: 'Saturdays, ages 6 to 12.' } });
    pickIn('Choose photos for Kids classes', 'kids.jpg');
    await waitFor(() => expect(within(frame()).getByRole('img', { name: 'Kids classes, photo 1 of 1' })).toBeTruthy());
    expect(within(frame()).getByRole('heading', { level: 2, name: 'Kids classes' })).toBeTruthy();
    expect(within(frame()).getByText('Saturdays, ages 6 to 12.')).toBeTruthy();
    next();

    // 13. How people reach you: nothing ticked, nothing typed; Next.
    expect(heading()).toBe('Contact details');
    next();

    // 14. The look.
    expect(heading()).toBe('Pick a look');
    fireEvent.click(within(screen.getByTestId('page-setup')).getByRole('radio', { name: /^Bold/ }));
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
    press('View my website');

    // The whole website, to press any part of; nothing sent yet.
    expect(screen.queryByTestId('page-setup')).toBeNull();
    expect(heading()).toBe('Here is your website');
    expect(screen.getByText('Press any part of your website to change it.')).toBeTruthy();
    expect(frame().querySelector('.pg-in').className).toContain('pg-bold');
    expect(within(frame()).getAllByTestId('page-membership')).toHaveLength(2);
    expect(within(frame()).getByText('Showers')).toBeTruthy();
    expect(api.setGymPage).not.toHaveBeenCalled();
    expect(api.addGymPagePhoto).not.toHaveBeenCalled();

    press('Publish');
    await screen.findByText('Published. Your website is live.');
    // The words first, still offline; the photos; then switched on last (round one, L1).
    expect(api.setGymPage).toHaveBeenCalledTimes(2);
    expect(api.setGymPage.mock.calls[1][1]).toMatchObject({ shown: true });
    // The trainer went with the first: the last sends them no more, so it is never refused as changed elsewhere (Q11).
    expect(api.setGymPage.mock.calls[1][1]).not.toHaveProperty('coaches');
    expect(api.addGymPagePhoto.mock.invocationCallOrder.every((at) => at < api.setGymPage.mock.invocationCallOrder[1])).toBe(true);
    expect(api.setGymPage.mock.calls[0][1]).toEqual({
      shown: false,
      shownWas: false,
      headline: 'Your space for strength and fitness in Leeds',
      about: expect.stringMatching(/^We provide a well-equipped training environment in Leeds/),
      facilities: ['showers'],
      ownFacilities: [],
      shownMemberships: [GOLD, STAFF],
      look: 'bold',
      colour: 'orange',
      highlights: [
        { title: 'Strength equipment', line: 'Free weights, racks and resistance machines' },
        { title: 'Extended access', line: 'Open 5am to 11pm, every day' },
      ],
      offer: { title: 'No joining fee this month', line: '', ends: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) },
      // The section, sent before its photo, placed where Add section stands: above Opening hours, which end the page.
      sections: [{ id: expect.stringMatching(UUID), title: 'Kids classes', words: 'Saturdays, ages 6 to 12.' }],
      sectionsAdded: [expect.stringMatching(UUID)],
      // The trainer, ticked as agreed, sent before their photo (Q11).
      coaches: [{ id: expect.stringMatching(UUID), staffUserId: SAM_USER, name: 'Sam O.', role: '', words: '', agreed: true, version: null }],
      coachesAdded: [expect.stringMatching(UUID)],
      parts: ['about', 'highlights', 'memberships', 'classes', 'facilities', 'coaches', 'faq', expect.stringMatching(UUID), 'hours'],
    });
    const kids = api.setGymPage.mock.calls[0][1].sections[0].id;
    const sam = api.setGymPage.mock.calls[0][1].coaches[0].id;
    expect(api.setGymPage.mock.calls[0][1].sectionsAdded).toEqual([kids]);
    expect(api.setGymPage.mock.calls[0][1].coachesAdded).toEqual([sam]);
    expect(api.setGymPage.mock.calls[0][1].parts[7]).toBe(kids);
    // Each photo sent once, to its own place: the trainer's to their own, the section's to the section's own id.
    expect(api.addGymPagePhoto.mock.calls.map((call) => [call[1], call[3]])).toEqual([
      ['b64-floor.jpg', 'main'],
      ['b64-showers.jpg', 'facilities'],
      ['b64-sam.jpg', `coach:${sam}`],
      ['b64-kids.jpg', kids],
    ]);
    expect(api.addGymPagePhoto.mock.invocationCallOrder[2]).toBeGreaterThan(api.setGymPage.mock.invocationCallOrder[0]);
    expect(api.addGymPagePhoto.mock.invocationCallOrder[3]).toBeGreaterThan(api.setGymPage.mock.invocationCallOrder[0]);
  });

  it('Skip the questions goes straight to the website, with nothing on it the business did not choose, and nothing to lose by leaving', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: NEW_PAGE } });
    api.setGymPage.mockImplementation((_gym, body) => Promise.resolve({ data: { page: { ...NEW_PAGE, ...body, setUp: true } } }));
    drawPage();
    await screen.findByRole('button', { name: 'Start' });
    press('Skip the questions');
    expect(heading()).toBe('Your website');
    expect(screen.getByTestId('page-frame')).toBeTruthy();
    // No suggested headline or About us, no membership ticked (round one, H2).
    expect(within(frame()).queryByText(/fully equipped gym|well-equipped training environment/)).toBeNull();
    expect(within(frame()).queryAllByTestId('page-membership')).toHaveLength(0);
    press('Publish');
    await screen.findByText('Published. Your website is live.');
    expect(api.setGymPage.mock.calls[0][1]).toEqual({ shown: true, shownWas: false, headline: '', about: '', facilities: [], ownFacilities: [] });
  });

  it('before the first question, leaving asks nothing: nothing has been chosen yet (round one, L6)', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: NEW_PAGE } });
    api.setGymPage.mockImplementation((_gym, body) => Promise.resolve({ data: { page: { ...NEW_PAGE, ...body, setUp: true } } }));
    drawPage();
    await screen.findByRole('button', { name: 'Start' });
    // Nothing chosen yet: leaving asks nothing (round one, L6).
    fireEvent.click(screen.getByRole('link', { name: 'Leads' }));
    expect(screen.queryByText(LEAVE_LINE)).toBeNull();
  });

  it('a question skipped puts back what was there: the headline, About us and memberships offered are not kept', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: NEW_PAGE } });
    api.setGymPage.mockImplementation((_gym, body) => Promise.resolve({ data: { page: { ...NEW_PAGE, ...body, setUp: true } } }));
    drawPage();
    await screen.findByRole('button', { name: 'Start' });
    press('Start');
    for (let i = 0; i < 14; i += 1) {
      if (heading() === 'Your headline') expect(screen.getByLabelText('Headline').value).toBe('A fully equipped gym in Leeds');
      if (heading() === 'Your memberships') expect(tick('Gold Monthly').getAttribute('aria-checked')).toBe('true');
      // A section added, with a photo of it, then skipped: neither is kept (Q10).
      if (heading() === 'Sections of your own') {
        press('Kids classes');
        pickIn('Choose photos for Kids classes', 'kids.jpg');
        await waitFor(() => expect(within(frame()).getByRole('img', { name: 'Kids classes, photo 1 of 1' })).toBeTruthy());
      }
      // A trainer added, named, ticked and with a photo, then skipped: none of it is kept (Q11).
      if (heading() === 'Your trainers') {
        press('Add a trainer');
        fireEvent.change(screen.getByLabelText('Name of the new trainer'), { target: { value: 'Jo' } });
        fireEvent.click(tick('Jo agreed to be on our website'));
        pickIn('Choose a photo of Jo', 'jo.jpg');
        await waitFor(() => expect(within(frame()).getByRole('img', { name: 'Jo' })).toBeTruthy());
      }
      press('Skip');
    }
    expect(within(frame()).queryByText('Jo')).toBeNull();
    expect(within(frame()).queryByRole('img', { name: 'Jo' })).toBeNull();
    expect(heading()).toBe('Here is your website');
    expect(within(frame()).queryByText('Kids classes')).toBeNull();
    expect(within(frame()).queryByRole('img', { name: /Kids classes/ })).toBeNull();
    expect(within(frame()).queryByText(/fully equipped gym|well-equipped training environment/)).toBeNull();
    expect(within(frame()).queryAllByTestId('page-membership')).toHaveLength(0);
    press('Publish');
    await screen.findByText('Published. Your website is live.');
    expect(api.setGymPage.mock.calls[0][1]).toEqual({ shown: true, shownWas: false, headline: '', about: '', facilities: [], ownFacilities: [] });
  });

  it('a website saved before opens straight on the website; a manager never sees the questions', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: { ...NEW_PAGE, setUp: true } } });
    drawPage();
    await screen.findByTestId('page-frame');
    expect(screen.queryByTestId('page-setup')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Start' })).toBeNull();
    press('Answer the questions again');
    expect(screen.getByText('Question 1 of 14')).toBeTruthy();
    cleanup();
    api.getGymPage.mockResolvedValue({ data: { page: { ...NEW_PAGE, mayChange: false } } });
    drawPage({ privileges: ['members.confirm'] });
    await screen.findByTestId('page-frame');
    expect(screen.queryByTestId('page-setup')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Start' })).toBeNull();
  });
});

// SAVE FOR LATER WHILE ANSWERING (33f-ii). The worst thing: a website half answered put in front of the public by somebody who
// asked only to keep it; then a live website changed by a press that did not say so, or answers said to be kept that were not.
describe('Save for later while answering the questions (33f-ii)', () => {
  const NEW_PAGE = { ...PAGE, setUp: false };
  const heading = () => document.querySelector('.c-h1').textContent;
  const next = () => press('Next');
  /** The api as the server is: what was saved last is what is read next. */
  const server = (start) => {
    let kept = start;
    api.getGymPage.mockImplementation(() => Promise.resolve({ data: { page: kept } }));
    api.setGymPage.mockImplementation((_gym, { shownWas, ...body }) => {
      // The server's own refusal: a save that leaves the website as it was, where it has been switched since.
      if (shownWas === body.shown && kept.shown !== body.shown) {
        const message = kept.shown ? GYM_PAGE_SWITCHED_WORDS.published : GYM_PAGE_SWITCHED_WORDS.offline;
        return Promise.reject(Object.assign(new Error('409'), { response: { status: 409, data: { error: 'website_switched', message } } }));
      }
      kept = { ...kept, ...body, setUp: true };
      return Promise.resolve({ data: { page: kept } });
    });
    api.addGymPagePhoto.mockImplementation((_gym, _base64, _key, place) => {
      kept = { ...kept, photos: [...kept.photos, { id: 'photo-1', place, width: 1200, height: 800 }] };
      return Promise.resolve({ data: { photo: { id: 'photo-1' } } });
    });
    return { now: () => kept, elsewhere: (change) => (kept = { ...kept, setUp: true, ...change }) };
  };
  /** Started, a headline typed, then on to About us with words of their own. */
  const toAbout = async (words) => {
    await screen.findByText("Let's build your website");
    press('Start');
    fireEvent.change(screen.getByLabelText('Headline'), { target: { value: 'Strong every day' } });
    next();
    press('Skip');
    press('Skip');
    expect(heading()).toBe('About us');
    if (words !== undefined) fireEvent.change(screen.getByLabelText('About us'), { target: { value: words } });
  };
  const leaveBox = () => within(screen.getByRole('alertdialog', { name: 'Leave your website?' }));
  const leave = () => fireEvent.click(screen.getByRole('link', { name: 'Leads' }));

  beforeEach(() => window.localStorage.clear());
  afterEach(() => window.localStorage.clear());

  it('the worst thing: saved part-way, from the question or from the box that asks, the website is never put online', async () => {
    const held = server(NEW_PAGE);
    drawPage();
    await toAbout('Open late.');
    press('Save for later');
    await screen.findByText('Your answers are saved');
    expect(held.now()).toMatchObject({ shown: false, headline: 'Strong every day', about: 'Open late.' });
    press('Carry on');
    fireEvent.change(screen.getByLabelText('About us'), { target: { value: 'Open early.' } });
    leave();
    fireEvent.click(leaveBox().getByRole('button', { name: 'Save for later' }));
    expect(await screen.findByText('The Leads page')).toBeTruthy();
    expect(held.now()).toMatchObject({ shown: false, about: 'Open early.' });
    // Every save it sent, not only the last: none switched it on.
    expect(api.setGymPage.mock.calls.length).toBeGreaterThan(1);
    expect(api.setGymPage.mock.calls.map((call) => call[1].shown)).toEqual(api.setGymPage.mock.calls.map(() => false));
  });

  // The website published in another window or on another device while the questions are open in this one.
  const PUBLISHED = { shown: true, headline: 'Strong every day', about: 'Ready words.', facilities: ['showers'] };
  it('published in another window meanwhile: Save for later never takes it offline, and says what happened', async () => {
    const held = server(NEW_PAGE);
    drawPage();
    await toAbout('Half words.');
    held.elsewhere(PUBLISHED);
    press('Save for later');
    expect(await screen.findByText(GYM_PAGE_SWITCHED_WORDS.published)).toBeTruthy();
    expect(held.now()).toMatchObject(PUBLISHED);
    expect(screen.queryByText('Your answers are saved')).toBeNull();
    // What they typed is still there, and the button now says what it would do: put it on the website.
    expect(screen.getByLabelText('About us').value).toBe('Half words.');
    expect(screen.queryByRole('button', { name: 'Save for later' })).toBeNull();
    press('Save changes');
    await waitFor(() => expect(held.now()).toMatchObject({ shown: true, about: 'Half words.' }));
    // What the other window changed and this one did not is kept.
    expect(held.now().facilities).toEqual(['showers']);
    expect(await screen.findByText('Saved. Your website is live.')).toBeTruthy();
    expect(screen.queryByText(/Nobody sees your website/)).toBeNull();
  });

  it('published in another window meanwhile: the box that asks before leaving never takes it offline either', async () => {
    const held = server(NEW_PAGE);
    drawPage();
    await toAbout('Half words.');
    held.elsewhere(PUBLISHED);
    leave();
    fireEvent.click(leaveBox().getByRole('button', { name: 'Save for later' }));
    expect(await leaveBox().findByText(GYM_PAGE_SWITCHED_WORDS.published)).toBeTruthy();
    expect(held.now()).toMatchObject(PUBLISHED);
    expect(screen.queryByText('The Leads page')).toBeNull();
    fireEvent.click(leaveBox().getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('The Leads page')).toBeTruthy();
    expect(held.now()).toMatchObject({ shown: true, about: 'Half words.', facilities: ['showers'] });
  });

  it('published in another window meanwhile: a photo alone is not put on the live website by Save for later', async () => {
    const held = server(NEW_PAGE);
    drawPage();
    await screen.findByText("Let's build your website");
    press('Start');
    press('Skip');
    press('Skip');
    fireEvent.change(screen.getByLabelText('Choose the big photo'), { target: { files: [new File(['x'], 'front.jpg', { type: 'image/jpeg' })] } });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save for later' }).disabled).toBe(false));
    held.elsewhere(PUBLISHED);
    press('Save for later');
    expect(await screen.findByText(GYM_PAGE_SWITCHED_WORDS.published)).toBeTruthy();
    expect(api.addGymPagePhoto).not.toHaveBeenCalled();
    expect(held.now()).toMatchObject({ ...PUBLISHED, photos: [] });
  });

  it('taken offline in another window meanwhile: Save changes never puts it back online', async () => {
    const held = server({ ...PAGE, ...PUBLISHED });
    drawPage();
    press2(await screen.findByRole('button', { name: 'Answer the questions again' }));
    fireEvent.change(await screen.findByLabelText('Headline'), { target: { value: 'New headline' } });
    held.elsewhere({ shown: false });
    leave();
    fireEvent.click(leaveBox().getByRole('button', { name: 'Save changes' }));
    expect(await leaveBox().findByText(GYM_PAGE_SWITCHED_WORDS.offline)).toBeTruthy();
    expect(held.now()).toMatchObject({ shown: false, headline: 'Strong every day' });
    fireEvent.click(leaveBox().getByRole('button', { name: 'Save for later' }));
    expect(await screen.findByText('The Leads page')).toBeTruthy();
    expect(held.now()).toMatchObject({ shown: false, headline: 'New headline' });
  });

  it('the answers survive leaving and coming back, and it opens at the question they stopped on', async () => {
    server(NEW_PAGE);
    drawPage();
    await toAbout('Open late.');
    leave();
    expect(leaveBox().getByText(LEAVE_LINE)).toBeTruthy();
    fireEvent.click(leaveBox().getByRole('button', { name: 'Save for later' }));
    expect(await screen.findByText('The Leads page')).toBeTruthy();
    cleanup();

    drawPage();
    expect(await screen.findByText('Question 4 of 14')).toBeTruthy();
    expect(heading()).toBe('About us');
    expect(screen.getByLabelText('About us').value).toBe('Open late.');
    expect(within(frame()).getByRole('heading', { level: 1 }).textContent).toBe('Strong every day');
    // Nothing typed since: leaving asks nothing.
    leave();
    expect(await screen.findByText('The Leads page')).toBeTruthy();
  });

  it('a suggestion they never touched is not saved as theirs: it is offered again, and Skip still leaves it out', async () => {
    const held = server(NEW_PAGE);
    drawPage();
    await toAbout();
    expect(screen.getByLabelText('About us').value).toMatch(/^We provide a well-equipped training environment/);
    leave();
    fireEvent.click(leaveBox().getByRole('button', { name: 'Save for later' }));
    expect(await screen.findByText('The Leads page')).toBeTruthy();
    expect(held.now()).toMatchObject({ headline: 'Strong every day', about: '' });
    cleanup();

    drawPage();
    await screen.findByText('Question 4 of 14');
    expect(screen.getByLabelText('About us').value).toMatch(/^We provide a well-equipped training environment/);
    press('Skip');
    expect(within(frame()).queryByText(/^We provide a well-equipped training environment/)).toBeNull();
    // Nothing but the suggestion was on screen, and it was skipped: there is nothing to lose.
    leave();
    expect(await screen.findByText('The Leads page')).toBeTruthy();
    expect(api.setGymPage).toHaveBeenCalledTimes(1);
  });

  it('a suggestion they never touched is nothing to lose: leaving asks nothing, on coming back and after Carry on', async () => {
    const held = server(NEW_PAGE);
    drawPage();
    await toAbout();
    press('Save for later');
    await screen.findByText('Your answers are saved');
    press('Carry on');
    expect(screen.getByLabelText('About us').value).toMatch(/^We provide a well-equipped training environment/);
    // Saved again with nothing new: the suggestion is still the app's, not theirs.
    press('Save for later');
    await screen.findByText('Your answers are saved');
    press('Carry on');
    leave();
    expect(await screen.findByText('The Leads page')).toBeTruthy();
    cleanup();

    drawPage();
    await screen.findByText('Question 4 of 14');
    expect(screen.getByLabelText('About us').value).toMatch(/^We provide a well-equipped training environment/);
    leave();
    expect(await screen.findByText('The Leads page')).toBeTruthy();
    cleanup();

    // Nor does it go on the website with See my website.
    drawPage();
    await screen.findByText('Question 4 of 14');
    press('See my website');
    expect(within(frame()).queryByText(/^We provide a well-equipped training environment/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel changes' })).toBeNull();
    expect(held.now()).toMatchObject({ shown: false, about: '' });
    expect(api.setGymPage).toHaveBeenCalledTimes(1);
  });

  it('Leave without saving keeps nothing: coming back starts at the beginning', async () => {
    server(NEW_PAGE);
    drawPage();
    await toAbout('Open late.');
    leave();
    fireEvent.click(leaveBox().getByRole('button', { name: 'Leave without saving' }));
    expect(await screen.findByText('The Leads page')).toBeTruthy();
    expect(api.setGymPage).not.toHaveBeenCalled();
    cleanup();
    drawPage();
    expect(await screen.findByText("Let's build your website")).toBeTruthy();
  });

  it('a save that is refused says why, leaves nobody anywhere, and every answer is still in its box', async () => {
    server(NEW_PAGE);
    api.setGymPage.mockRejectedValue(Object.assign(new Error('503'), { response: { status: 503, data: { message: 'We are restarting. Try again in a minute.' } } }));
    drawPage();
    await toAbout('Open late.');
    leave();
    fireEvent.click(leaveBox().getByRole('button', { name: 'Save for later' }));
    expect(await leaveBox().findByText('We are restarting. Try again in a minute.')).toBeTruthy();
    expect(screen.queryByText('The Leads page')).toBeNull();
    fireEvent.click(leaveBox().getByRole('button', { name: 'Stay here' }));
    expect(screen.getByLabelText('About us').value).toBe('Open late.');
    press('Save for later');
    expect(await screen.findByText('We are restarting. Try again in a minute.')).toBeTruthy();
    expect(screen.queryByText('Your answers are saved')).toBeNull();
    expect(screen.getByLabelText('About us').value).toBe('Open late.');
    expect(within(frame()).getByRole('heading', { level: 1 }).textContent).toBe('Strong every day');
  });

  it('a live website answered again never says Save for later: the box says Save changes puts them on the website', async () => {
    const held = server({ ...PAGE, shown: true, headline: 'Strong every day' });
    drawPage();
    press2(await screen.findByRole('button', { name: 'Answer the questions again' }));
    fireEvent.change(screen.getByLabelText('Headline'), { target: { value: 'Stronger every day' } });
    expect(screen.queryByRole('button', { name: 'Save for later' })).toBeNull();
    leave();
    expect(leaveBox().queryByRole('button', { name: 'Save for later' })).toBeNull();
    expect(leaveBox().getByText('Save changes puts them on your website now.')).toBeTruthy();
    expect(api.setGymPage).not.toHaveBeenCalled();
    fireEvent.click(leaveBox().getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('The Leads page')).toBeTruthy();
    expect(held.now()).toMatchObject({ shown: true, headline: 'Stronger every day' });
    cleanup();
    // A live website opens on itself, never on a question.
    drawPage();
    await screen.findByText('Your website is live.');
    expect(screen.queryByText(/^Question /)).toBeNull();
  });

  it('a box that cannot be saved as typed: no save is offered, and the box says so', async () => {
    server(NEW_PAGE);
    drawPage();
    await toAbout('Pay your fees to ironfit@okaxis on Google Pay.');
    leave();
    expect(leaveBox().queryByRole('button', { name: 'Save for later' })).toBeNull();
    expect(leaveBox().getByText("A box in About us can't be saved as it is. Stay here to fix it, or leave without saving.")).toBeTruthy();
    fireEvent.click(leaveBox().getByRole('button', { name: 'Stay here' }));
    expect(screen.getByRole('button', { name: 'Save for later' }).disabled).toBe(true);
  });

  it('come back to the questions, somebody who wants the whole website sees it in one press, and it stays so', async () => {
    server(NEW_PAGE);
    drawPage();
    await toAbout('Open late.');
    press('Save for later');
    await screen.findByText('Your answers are saved');
    cleanup();
    drawPage();
    await screen.findByText('Question 4 of 14');
    press('See my website');
    expect(heading()).toBe('Your website');
    cleanup();
    drawPage();
    await screen.findByText('Not published yet. Press Publish to put it online.');
    expect(screen.queryByText(/^Question /)).toBeNull();
  });

  it("the browser's Back asks too, and leaving from there goes to the page they came from", async () => {
    server(NEW_PAGE);
    current.org = ORG;
    window.history.replaceState(null, '', '/console/canal-street/leads');
    render(
      <BrowserRouter>
        <Routes>
          <Route path="/console/:orgSlug/page" element={<ConsoleGymPage />} />
          <Route path="*" element={<Link to="/console/canal-street/page">Open your website</Link>} />
        </Routes>
      </BrowserRouter>,
    );
    fireEvent.click(screen.getByRole('link', { name: 'Open your website' }));
    await toAbout('Open late.');
    window.history.back();
    await screen.findByRole('alertdialog', { name: 'Leave your website?' });
    fireEvent.click(leaveBox().getByRole('button', { name: 'Stay here' }));
    expect(screen.getByLabelText('About us').value).toBe('Open late.');
    window.history.back();
    await screen.findByRole('alertdialog', { name: 'Leave your website?' });
    fireEvent.click(leaveBox().getByRole('button', { name: 'Save for later' }));
    expect(await screen.findByRole('link', { name: 'Open your website' })).toBeTruthy();
    expect(window.location.pathname).toBe('/console/canal-street/leads');
    // Saved, so Back asks nothing the next time, and one press of it leaves.
    fireEvent.click(screen.getByRole('link', { name: 'Open your website' }));
    await screen.findByText('Question 4 of 14');
    window.history.back();
    expect(await screen.findByRole('link', { name: 'Open your website' })).toBeTruthy();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});

describe('the business’s own words (Q9-b)', () => {
  it('an idea’s blank stops Save, and the bar opens Why choose us, where it is', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    api.setGymPage.mockImplementation((_gym, body) => Promise.resolve({ data: { page: { ...PAGE, ...body } } }));
    drawPage();
    const box = await open('highlights');
    fireEvent.click(within(box).getByRole('button', { name: /^On-site parking/ }));
    expect(within(box).getByText('Fill in the words in square brackets, or take them out.')).toBeTruthy();
    expect(screen.getByText('Your website can’t be saved until a box in Why choose us is fixed.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save for later' }).disabled).toBe(true);
    press('All of your website');
    press('Open Why choose us');
    const again = screen.getByRole('group', { name: 'Change why choose us' });
    fireEvent.change(within(again).getByLabelText('Line under highlight 1'), { target: { value: 'Free parking behind the gym' } });
    save();
    await screen.findByText(SAVED_OFF);
    expect(api.setGymPage.mock.calls[0][1]).toEqual({ shown: false, shownWas: false, headline: '', about: '', facilities: [], ownFacilities: [], highlights: [{ title: 'On-site parking', line: 'Free parking behind the gym' }] });
  });

  it('an offer whose last day has passed is said to have ended, is not drawn, and needs a new last day to be changed', async () => {
    const ended = { title: 'No joining fee in January', line: '', ends: '2020-01-31' };
    api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, offer: ended } } });
    drawPage({ timezone: 'Europe/London' });
    await screen.findByText(/^Your offer ended on .+\. Visitors no longer see it\.$/);
    expect(within(frame()).queryByText('No joining fee in January')).toBeNull();
    const box = await open('offer');
    expect(within(box).getByText('This offer ended on Fri 31 Jan 2020. Visitors no longer see it. Pick a new last day or remove it.')).toBeTruthy();
    // Kept as it is, nothing stops other changes being saved.
    expect(screen.queryByText(/can’t be saved/)).toBeNull();
    fireEvent.change(within(box).getByLabelText('Title of the offer'), { target: { value: 'No joining fee in February' } });
    expect(within(box).getByText('Pick today or a later day.')).toBeTruthy();
    expect(screen.getByText('Your website can’t be saved until a box in Special offer is fixed.')).toBeTruthy();
    press('Remove the offer');
    expect(screen.queryByText(/can’t be saved/)).toBeNull();
    expect(within(frame()).getByText('No special offer. Visitors don’t see this until you add one.')).toBeTruthy();
  });

  it('the FAQ opens from its own Change, its name kept in capitals', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, questions: [{ question: 'Can I visit before joining?', answer: 'Yes.' }] } } });
    drawPage();
    const box = await open('faq');
    expect(within(box).getByLabelText('Question 1').value).toBe('Can I visit before joining?');
  });

  it('a Save pressed after midnight on an offer changed on its last day is held, and the bar names the box', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-31T22:00:00Z') });
    try {
      api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, offer: { title: 'No joining fee in January', line: '', ends: '2027-01-31' } } } });
      drawPage({ timezone: 'Europe/London' });
      const box = await open('offer');
      fireEvent.change(within(box).getByLabelText('Title of the offer'), { target: { value: 'No joining fee this January' } });
      expect(screen.queryByText(/can’t be saved/)).toBeNull();
      // 00:30 in London, 1 February: nothing has drawn the page since.
      vi.setSystemTime(new Date('2027-02-01T00:30:00Z'));
      save();
      expect(await screen.findByText('Your website can’t be saved until a box in Special offer is fixed.')).toBeTruthy();
      expect(within(box).getByText('Pick today or a later day.')).toBeTruthy();
      expect(api.setGymPage).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('the parts of the website that are not sections', () => {
  it('the opening hours it shows have a button to where they are set, which asks first once the website has changes not saved (23d)', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    drawPage();
    const hours = await open('hours');
    expect(within(hours).getByText("Your website shows your opening hours, and on a day you close, that day's closure note.")).toBeTruthy();
    const link = within(hours).getByRole('link', { name: 'Change opening hours' });
    expect(link.getAttribute('href')).toBe('/console/canal-street/settings#opening-hours');
    expect(link.getAttribute('target')).toBeNull();
    // With a change to the website not saved, the press asks before it leaves.
    fireEvent.change(within(await open('top')).getByLabelText('Headline'), { target: { value: 'Open all night' } });
    const box = await open('hours');
    expect(within(box).queryByRole('link', { name: 'Change opening hours' })).toBeNull();
    fireEvent.click(within(box).getByRole('button', { name: 'Change opening hours' }));
    expect(screen.getByText("You'll leave this page, and what you typed here won't be saved.")).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Leave this page' }).getAttribute('href')).toBe('/console/canal-street/settings#opening-hours');
    press('Stay here');
    expect(screen.queryByRole('link', { name: 'Leave this page' })).toBeNull();
    expect(api.setGymPage).not.toHaveBeenCalled();
  });

  it('somebody who cannot change the opening hours has no button to them', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    drawPage({ privileges: ['members.confirm', 'members.manage'] });
    const hours = await open('hours');
    expect(within(hours).getByText(/Your website shows your opening hours/)).toBeTruthy();
    expect(within(hours).getByText('The owner sets them in Settings.')).toBeTruthy();
    expect(within(hours).queryByRole('link', { name: /opening hours/ })).toBeNull();
  });

  it('the opening hours are drawn on the website from Settings; hours that cannot be read are left out, and it says so', async () => {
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
    const code = within(contact).getByLabelText('Code for another website');
    expect(code.value).toContain(`src="${window.location.origin}/gyms/canal-street-gym?embed=1"`);
    expect(code.value).toContain('title="Get in touch with Canal Street Gym"');
  });

  it("the website's forms are checked as a visitor's are, and say nothing was sent (a manager's, with nothing over them)", async () => {
    const GOLD = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const LINES = [line(GOLD, 'Gold Monthly')];
    api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, memberships: LINES, mayChange: false } } });
    drawPage({ privileges: ['members.confirm'] });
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

  it('a line visitors can pay for online (Q7): its switch is on, and the preview has the same Pay online box, sending nothing', async () => {
    const GOLD = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const DESK = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    api.getGymPayments.mockResolvedValue({ data: { payments: payments() } });
    api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, memberships: [line(GOLD, 'Gold Monthly', { online: true, payOnline: true }), line(DESK, 'Desk Pack', { online: false })] } } });
    drawPage({ privileges: ['org.manage', 'members.confirm', 'memberships.manage'] });
    const part = await open('memberships');
    expect(within(part).getByRole('switch', { name: 'Online payment for Gold Monthly' }).getAttribute('aria-checked')).toBe('true');
    const page = await screen.findByTestId('page-frame');
    const gold = within(page).getAllByTestId('page-membership').find((li) => within(li).queryByRole('heading', { name: 'Gold Monthly' }) !== null);
    fireEvent.click(within(gold).getByRole('button', { name: 'Join' }));
    const box = within(gold).getByTestId('join-box');
    expect(box.textContent).toContain('Join Canal Street Gym online and pay now.');
    fireEvent.change(within(box).getByLabelText('Name'), { target: { value: 'Asha Rao' } });
    fireEvent.change(within(box).getByLabelText('Email *'), { target: { value: 'asha@gmail.com' } });
    fireEvent.click(within(box).getByRole('button', { name: 'Email me a code' }));
    expect(within(box).getByRole('status').textContent).toBe('Under 18? Join at the front desk with a parent or guardian.');
    fireEvent.click(within(box).getByLabelText(/I'm 18 or older/));
    fireEvent.click(within(box).getByRole('button', { name: 'Email me a code' }));
    expect(within(box).getByRole('status').textContent).toBe('This is a preview, so nothing was sent.');
    fireEvent.click(within(box).getByRole('button', { name: 'Or send your details and pay when you visit Canal Street Gym' }));
    expect(within(box).queryByTestId('pay-online')).toBeNull();
  });

  // ONLINE PAYMENT (Q4; Kd, 2026-12-19): each membership in a box of its own, with an Online payment switch in plain sight,
  // saved with the website's Save. It is the website's own setting, apart from Sell in the app.
  describe('online payment on each membership (Q4)', () => {
    const GOLD = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const DESK = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    const TRIAL = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
    const LINES = [
      line(GOLD, 'Gold Monthly', { online: true, payOnline: true }),
      line(DESK, 'Desk Pack', { online: false }),
      line(TRIAL, 'Free trial', { ask: 'trial', free: true, price: 'Free', amount: 'Free', per: '' }),
    ];
    const MANAGES = ['org.manage', 'members.confirm', 'memberships.manage'];
    const row = (part, id) => part.querySelector(`[data-membership-line="${id}"]`);

    it('each says On or Off in words, with what visitors do; a switch changes nothing until Save, which sends exactly the lines switched on', async () => {
      api.getGymPayments.mockResolvedValue({ data: { payments: payments() } });
      api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, memberships: LINES } } });
      api.setGymPage.mockImplementation((_gym, body) => Promise.resolve({ data: { page: { ...PAGE, ...body, memberships: LINES } } }));
      drawPage({ privileges: MANAGES });
      const part = await open('memberships');
      await waitFor(() => expect(api.getGymPayments).toHaveBeenCalledWith(GYM));
      expect(row(part, GOLD).textContent).toContain('Online paymentOn');
      expect(row(part, GOLD).textContent).toContain('Visitors choose: pay online when they join, or pay at the front desk.');
      expect(row(part, DESK).textContent).toContain('Online paymentOff');
      expect(row(part, DESK).textContent).toContain('Visitors send their details and pay at the front desk.');
      // Free and a trial: nothing to pay, so no switch.
      expect(row(part, TRIAL).textContent).toContain('Free: nothing to pay.');
      expect(within(row(part, TRIAL)).queryByRole('switch')).toBeNull();

      const desk = within(part).getByRole('switch', { name: 'Online payment for Desk Pack' });
      expect(desk.getAttribute('aria-checked')).toBe('false');
      fireEvent.click(desk);
      expect(desk.getAttribute('aria-checked')).toBe('true');
      expect(row(part, DESK).textContent).toContain('Online paymentOn');
      expect(api.setGymPage).not.toHaveBeenCalled();
      fireEvent.click(within(part).getByRole('switch', { name: 'Online payment for Gold Monthly' }));
      save();
      await screen.findByText(SAVED_OFF);
      // Only the switches changed: a page loaded before somebody else's Save never puts back what they switched.
      expect(api.setGymPage.mock.calls[0][1].payOnline).toEqual({ on: [DESK], off: [GOLD] });
    });

    it('a Save that does not touch a switch sends none, so nothing about online payment is sent', async () => {
      api.getGymPayments.mockResolvedValue({ data: { payments: payments() } });
      api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, memberships: LINES } } });
      api.setGymPage.mockImplementation((_gym, body) => Promise.resolve({ data: { page: { ...PAGE, ...body, memberships: LINES } } }));
      drawPage({ privileges: MANAGES });
      const about = await open('about');
      fireEvent.change(within(about).getByLabelText('About us'), { target: { value: 'Open late.' } });
      save();
      await screen.findByText(SAVED_OFF);
      expect('payOnline' in api.setGymPage.mock.calls[0][1]).toBe(false);
    });

    it('Square not connected: Off, the switch held off, and Connect Square opens Payments; one already on can still be turned off', async () => {
      api.getGymPayments.mockResolvedValue({ data: { payments: payments({ square: null }) } });
      api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, memberships: LINES.map((m) => (m.typeId === GOLD ? { ...m, online: false } : m)) } } });
      drawPage({ privileges: MANAGES });
      const part = await open('memberships');
      await waitFor(() => expect(row(part, DESK).textContent).toContain('Connect Square to take payments online.'));
      expect(row(part, DESK).textContent).toContain('Online paymentOff');
      expect(within(part).getByRole('switch', { name: 'Online payment for Desk Pack' }).disabled).toBe(true);
      // Where this person reaches Payments.
      expect(within(row(part, DESK)).getByRole('link', { name: 'Connect Square' }).getAttribute('href')).toBe('/console/canal-street/settings#payments');
      expect(row(part, GOLD).textContent).toContain('Online paymentWaiting for Square');
      expect(row(part, GOLD).textContent).toContain("Visitors can't pay online until Square is set up.");
      expect(within(part).getByRole('switch', { name: 'Online payment for Gold Monthly' }).disabled).toBe(false);
    });

    it("switched on but its price isn't in Square's currency: it says why it is not working", async () => {
      api.getGymPayments.mockResolvedValue({ data: { payments: payments() } });
      api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, memberships: [line(GOLD, 'Gold Monthly', { online: false, payOnline: true, whyNotOnline: 'currency' })] } } });
      drawPage({ privileges: MANAGES });
      const part = await open('memberships');
      await waitFor(() => expect(row(part, GOLD).textContent).toContain('Online paymentNot working'));
      expect(row(part, GOLD).textContent).toContain("its price isn't in your Square account's currency");
    });

    it('switched on, Square connected but its permission to take payments missing: Reconnect Square, never the currency', async () => {
      api.getGymPayments.mockResolvedValue({ data: { payments: payments({ allowFor: ['app_payments'] }) } });
      api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, memberships: [line(GOLD, 'Gold Monthly', { online: false, payOnline: true, whyNotOnline: 'square' })] } } });
      drawPage({ privileges: MANAGES });
      const part = await open('memberships');
      await waitFor(() => expect(row(part, GOLD).textContent).toContain("Visitors can't pay for it online until you reconnect Square."));
      expect(row(part, GOLD).textContent).toContain('Online paymentNot working');
      expect(row(part, GOLD).textContent).not.toContain('currency');
      expect(within(row(part, GOLD)).getByRole('link', { name: 'Reconnect Square' }).getAttribute('href')).toBe('/console/canal-street/settings#payments');
    });

    it('Square cannot be read: a line switched on that visitors cannot pay for never says On', async () => {
      api.getGymPayments.mockRejectedValue(new Error('offline'));
      api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, memberships: [line(GOLD, 'Gold Monthly', { online: false, payOnline: true, whyNotOnline: 'square' })] } } });
      drawPage({ privileges: MANAGES });
      const part = await open('memberships');
      await waitFor(() => expect(api.getGymPayments).toHaveBeenCalled());
      expect(row(part, GOLD).textContent).toContain('Online paymentNot working');
      expect(row(part, GOLD).textContent).toContain("Visitors can't pay for it online right now.");
      expect(row(part, GOLD).textContent).not.toContain('Online paymentOn');
    });

    it('whoever may change the website has the switch, Memberships\' tick or not; staff who cannot change it get no switch anywhere, and Square is not read for them', async () => {
      api.getGymPayments.mockResolvedValue({ data: { payments: payments() } });
      api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, memberships: LINES } } });
      drawPage({ privileges: ['org.manage', 'members.confirm'] });
      const theirs = await open('memberships');
      expect(within(theirs).getByRole('switch', { name: 'Online payment for Desk Pack' })).toBeTruthy();
      cleanup();
      api.getGymPayments.mockClear();
      api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, memberships: LINES, mayChange: false } } });
      drawPage({ privileges: ['members.confirm'] });
      await screen.findByTestId('page-frame');
      expect(screen.queryAllByRole('switch')).toHaveLength(0);
      expect(api.getGymPayments).not.toHaveBeenCalled();
    });
  });
});

describe('sections of the business’s own (Q10)', () => {
  const KIDS = 'aaaaaaaa-1111-4aaa-8aaa-aaaaaaaaaaaa';
  const LADIES = 'bbbbbbbb-2222-4bbb-8bbb-bbbbbbbbbbbb';
  const KIDS_PHOTO = 'cccccccc-3333-4ccc-8ccc-cccccccccccc';
  const SAVED = {
    ...PAGE,
    shown: true,
    sections: [
      { id: KIDS, title: 'Kids classes', words: 'Saturdays, ages 6 to 12.' },
      { id: LADIES, title: 'Ladies hours', words: 'Weekdays 10 till 12.' },
    ],
    // Ladies hours is hidden.
    parts: ['about', KIDS, 'memberships', 'facilities', 'hours'],
    photos: [{ id: KIDS_PHOTO, width: 800, height: 600, place: KIDS, uploadKey: 'dddddddd-4444-4ddd-8ddd-dddddddddddd' }],
  };

  // Second re-check, H: a Save refused because the sections were changed in another window. The builder shows those changes
  // with this window's own, and Save pressed again does only what this window did.
  const refused = () => Object.assign(new Error('409'), { response: { status: 409, data: { error: 'sections_changed', message: SECTION_WORDS.changed } } });
  const typeKids = (words) => {
    fireEvent.click(within(frame()).getByRole('button', { name: 'Change kids classes' }));
    const box = screen.getByRole('group', { name: 'Change kids classes' });
    fireEvent.change(within(box).getByLabelText('What it says about Kids classes'), { target: { value: words } });
    return box;
  };

  it('another window added a section: Save is refused in words, the section comes in, and Save pressed again keeps it', async () => {
    const BOXING = { id: 'eeeeeeee-5555-4eee-8eee-eeeeeeeeeeee', title: 'Boxing', words: 'Pads and bags.' };
    const THERE = { ...SAVED, sections: [...SAVED.sections, BOXING], parts: ['about', KIDS, BOXING.id, 'memberships', 'facilities', 'hours'] };
    api.getGymPage.mockResolvedValueOnce({ data: { page: SAVED } }).mockResolvedValue({ data: { page: THERE } });
    api.setGymPage.mockRejectedValueOnce(refused()).mockImplementation((_gym, body) => Promise.resolve({ data: { page: { ...THERE, ...body } } }));
    drawPage();
    await screen.findByTestId('page-frame');
    typeKids('Saturday mornings.');
    press('Save changes');
    expect((await screen.findByRole('alert')).textContent).toBe(SECTION_WORDS.changed);
    // Boxing, added in the other window, is on the website here now; Kids classes keeps the words typed here.
    await waitFor(() => expect(within(frame()).getByRole('heading', { level: 2, name: 'Boxing' })).toBeTruthy());
    expect(within(frame()).getByText('Saturday mornings.')).toBeTruthy();
    press('Save changes');
    await screen.findByText(SAVED_ON);
    const again = api.setGymPage.mock.calls[1][1];
    expect(again).not.toHaveProperty('sectionsRemoved');
    expect(again).not.toHaveProperty('sectionsAdded');
    expect(again.sections.map((one) => [one.id, one.words])).toEqual([
      [KIDS, 'Saturday mornings.'],
      [LADIES, 'Weekdays 10 till 12.'],
      [BOXING.id, 'Pads and bags.'],
    ]);
  });

  it('the page cannot be read again after the refusal: the words say how to see the changes, never that they are shown', async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: SAVED } }).mockRejectedValue(new Error('offline'));
    api.setGymPage.mockRejectedValueOnce(refused());
    drawPage();
    await screen.findByTestId('page-frame');
    typeKids('Saturday mornings.');
    press('Save changes');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(SECTION_WORDS.changed_unread));
    // The draft stays as typed, to be saved once the page is read again.
    expect(within(frame()).getByText('Saturday mornings.')).toBeTruthy();
  });

  it('another window removed the section being changed: Save is refused in words, its box closes, and it is not put back', async () => {
    const THERE = { ...SAVED, sections: [SAVED.sections[1]], parts: ['about', 'memberships', 'facilities', 'hours'], photos: [] };
    api.getGymPage.mockResolvedValueOnce({ data: { page: SAVED } }).mockResolvedValue({ data: { page: THERE } });
    api.setGymPage.mockRejectedValueOnce(refused()).mockImplementation((_gym, body) => Promise.resolve({ data: { page: { ...THERE, ...body } } }));
    drawPage();
    await screen.findByTestId('page-frame');
    // This window changes Kids classes' words and moves it up.
    const box = typeKids('Saturday mornings.');
    fireEvent.click(within(box).getByRole('button', { name: 'Move up' }));
    press('Save changes');
    expect((await screen.findByRole('alert')).textContent).toBe(SECTION_WORDS.changed);
    // Kids classes is gone from the website and its box closed; with nothing left of this window's own, nothing to save.
    await waitFor(() => expect(within(frame()).queryByRole('heading', { level: 2, name: 'Kids classes' })).toBeNull());
    // Its box closed: the panel is the whole website's again, never an empty box with no title.
    expect(screen.queryByRole('group', { name: /^Change/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'All of your website' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Add a section' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
    expect(api.setGymPage).toHaveBeenCalledTimes(1);
  });

  it('the worst thing: a section removed goes from the website with its photo on Save, asked first; a hidden one is drawn nowhere', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: SAVED } });
    api.setGymPage.mockImplementation((_gym, body) => Promise.resolve({ data: { page: { ...SAVED, ...body, photos: [] } } }));
    drawPage();
    await screen.findByTestId('page-frame');
    // Kids classes is drawn with its words and photo, in its place; Ladies hours, hidden, nowhere on the website.
    expect(drawnParts()).toEqual(['offer', 'top', 'about', KIDS, 'memberships', 'facilities', 'hours', 'contact']);
    expect(within(frame()).getByRole('heading', { level: 2, name: 'Kids classes' })).toBeTruthy();
    expect(within(frame()).getByRole('img', { name: 'Kids classes, photo 1 of 1' })).toBeTruthy();
    expect(within(frame()).queryByText(/Ladies hours|Weekdays 10 till 12/)).toBeNull();
    // It is listed under Hidden parts by its title.
    expect(screen.getByRole('button', { name: 'Show Ladies hours' })).toBeTruthy();

    // Pressed, Kids classes opens its own box; Remove asks first, and Keep it keeps it.
    fireEvent.click(within(frame()).getByRole('button', { name: 'Change kids classes' }));
    const box = screen.getByRole('group', { name: 'Change kids classes' });
    expect(within(box).getByLabelText('Title of Kids classes').value).toBe('Kids classes');
    expect(within(box).getByRole('button', { name: 'Move up' })).toBeTruthy();
    // Its photos stay in it: none is made the big photo at the top (Q10).
    expect(within(box).getByRole('button', { name: 'Remove photo 1' })).toBeTruthy();
    expect(within(box).queryByRole('button', { name: /the big photo at the top/ })).toBeNull();
    fireEvent.click(within(box).getByRole('button', { name: 'Remove Kids classes' }));
    expect(screen.getByText('Remove Kids classes?')).toBeTruthy();
    press('Keep it');
    expect(within(frame()).getByRole('heading', { level: 2, name: 'Kids classes' })).toBeTruthy();
    fireEvent.click(within(box).getByRole('button', { name: 'Remove Kids classes' }));
    press('Remove section');
    // The box closes, and the section and its photo are off the website at once; nothing is sent until Save.
    expect(screen.queryByRole('group', { name: 'Change kids classes' })).toBeNull();
    expect(within(frame()).queryByText(/Kids classes|Saturdays, ages 6 to 12/)).toBeNull();
    expect(within(frame()).queryByRole('img', { name: /Kids classes/ })).toBeNull();
    expect(api.setGymPage).not.toHaveBeenCalled();

    // The server, read again after Save: the section and its photo gone.
    api.getGymPage.mockResolvedValue({ data: { page: { ...SAVED, sections: [SAVED.sections[1]], parts: ['about', 'memberships', 'facilities', 'hours'], photos: [] } } });
    press('Save changes');
    await screen.findByText(SAVED_ON);
    // Every section kept is sent and the one removed named, so it is removed with its photo; the parts no longer name it.
    expect(api.setGymPage.mock.calls[0][1]).toMatchObject({
      sections: [{ id: LADIES, title: 'Ladies hours', words: 'Weekdays 10 till 12.' }],
      sectionsRemoved: [KIDS],
      parts: ['about', 'memberships', 'facilities', 'hours'],
    });
    // The server removes the section's photo with it, in the same save: it is not asked to again.
    expect(api.removeGymPagePhoto).not.toHaveBeenCalled();
    expect(api.addGymPagePhoto).not.toHaveBeenCalled();
    expect(api.orderGymPagePhotos).not.toHaveBeenCalled();
    expect(screen.queryByText(/couldn.t save/)).toBeNull();
    expect(within(frame()).queryByText(/Kids classes/)).toBeNull();
  });

  it('Add a section opens its own box; Save waits for its title, the bar naming it; shown again from Hidden parts it goes where Add section stands', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: SAVED } });
    api.setGymPage.mockImplementation((_gym, body) => Promise.resolve({ data: { page: { ...SAVED, ...body } } }));
    drawPage();
    await screen.findByTestId('page-frame');
    expect(screen.getByText('2 of 6 sections of your own')).toBeTruthy();
    press('Add a section');
    const box = screen.getByRole('group', { name: 'Change new section' });
    expect(within(box).getByLabelText('Title of the new section').value).toBe('');
    // Drawn on the website at once, above Opening hours, as Your section until it has a title.
    expect(drawnParts().at(-3)).toMatch(UUID);
    expect(within(frame()).getByRole('heading', { level: 2, name: 'Your section' })).toBeTruthy();
    expect(within(box).getByText('Give this section a title, or remove it.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save changes' }).disabled).toBe(true);
    fireEvent.click(within(box).getByRole('button', { name: 'All of your website' }));
    expect(screen.getByText('Your website can’t be saved until a box in New section is fixed.')).toBeTruthy();
    press('Open New section');
    const again = screen.getByRole('group', { name: 'Change new section' });
    fireEvent.change(within(again).getByLabelText('Title of the new section'), { target: { value: '  Personal   training ' } });
    fireEvent.change(within(again).getByLabelText('What it says about Personal training'), { target: { value: 'One to one.\n\n\n\nBook at the desk.' } });
    expect(within(frame()).getByRole('heading', { level: 2, name: 'Personal training' })).toBeTruthy();
    fireEvent.click(within(again).getByRole('button', { name: 'Done' }));
    // Ladies hours shown again: it goes where Add section stands too.
    press('Show Ladies hours');
    press('Save changes');
    await screen.findByText(SAVED_ON);
    const sent = api.setGymPage.mock.calls[0][1];
    const added = sent.sections[2]?.id;
    expect(added).toMatch(UUID);
    expect(sent.sections).toEqual([...SAVED.sections, { id: added, title: 'Personal training', words: 'One to one.\n\nBook at the desk.' }]);
    expect(sent.parts).toEqual(['about', KIDS, 'memberships', 'facilities', added, LADIES, 'hours']);
  });

  it('a seventh cannot be added; the ideas are titles for the business’s kind, one added once', async () => {
    const six = Array.from({ length: 6 }, (_, i) => ({ id: `eeeeeeee-000${i}-4eee-8eee-eeeeeeeeeeee`, title: `Section ${i + 1}`, words: '' }));
    api.getGymPage.mockResolvedValue({ data: { page: { ...SAVED, sections: six, parts: ['about', ...six.map((one) => one.id)], photos: [] } } });
    drawPage();
    await screen.findByTestId('page-frame');
    expect(screen.getByRole('button', { name: 'Add a section' }).disabled).toBe(true);
    expect(screen.getByText('Your website shows up to 6 sections of your own. Remove one to add another.')).toBeTruthy();
    const ideas = screen.getByRole('group', { name: 'Section ideas' });
    expect(within(ideas).getAllByRole('button').map((b) => b.textContent)).toEqual(['Personal training', 'Group classes', 'Kids classes', 'Women-only hours', 'Corporate memberships']);
    for (const b of within(ideas).getAllByRole('button')) expect(b.disabled).toBe(true);
  });
});

describe('the look and colour (Q3)', () => {
  const look = (name) => within(screen.getByRole('radiogroup', { name: 'Look' })).getByRole('radio', { name: new RegExp(`^${name}`) });
  const colour = (name) => within(screen.getByRole('radiogroup', { name: 'Colour' })).getByRole('radio', { name });

  it('a look and colour picked are drawn at once, wait for Save, are sent once with it, and a save of the words alone never sends them', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    api.setGymPage.mockImplementation((_gym, body) => Promise.resolve({ data: { page: { ...PAGE, ...body } } }));
    drawPage();
    await screen.findByRole('radiogroup', { name: 'Look' });
    // A website never given a look shows the one it has: Clean, orange.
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
    expect(api.setGymPage).not.toHaveBeenCalled();
    save();
    await screen.findByText(SAVED_OFF);
    expect(api.setGymPage).toHaveBeenCalledTimes(1);
    expect(api.setGymPage).toHaveBeenCalledWith(GYM, { shown: false, shownWas: false, headline: '', about: '', facilities: [], ownFacilities: [], look: 'bold', colour: 'blue' });

    fireEvent.change(within(await open('about')).getByLabelText('About us'), { target: { value: 'Open late.' } });
    save();
    await waitFor(() => expect(api.setGymPage).toHaveBeenCalledTimes(2));
    expect(api.setGymPage.mock.calls[1][1]).toEqual({ shown: false, shownWas: false, headline: '', about: 'Open late.', facilities: [], ownFacilities: [] });
  });

  it('Comic (Q13-a): one look more, drawn at once with the drawings for the business’s own kind, waiting for Save', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    api.setGymPage.mockImplementation((_gym, body) => Promise.resolve({ data: { page: { ...PAGE, ...body } } }));
    drawPage({ orgType: 'yoga_studio' });
    await screen.findByRole('radiogroup', { name: 'Look' });
    expect(within(screen.getByRole('radiogroup', { name: 'Look' })).getAllByRole('radio').map((r) => r.textContent)).toEqual(['Clean', 'Bold', 'Big photo', 'Calm', 'Comic', 'X-ray', 'Paper cutouts', 'Liquid', 'Pull-back', 'Flyover', '3D gallery', 'Dots', 'Showroom', 'Drive']);
    expect(within(frame()).queryAllByTestId('comic-panel')).toEqual([]);
    fireEvent.click(look('Comic'));
    expect(frame().querySelector('.pg-in').className).toContain('pg-comic');
    const drawn = within(frame()).getAllByTestId('comic-panel').map((figure) => figure.querySelector('img').getAttribute('src'));
    // The first screen's five, on a website with nothing in it yet.
    expect(drawn).toEqual([1, 2, 3, 4, 5].map((n) => expect.stringContaining(`/comic/yoga_studio/${String(n)}-1100.webp`)));
    expect(api.setGymPage).not.toHaveBeenCalled();
    save();
    await screen.findByText(SAVED_OFF);
    expect(api.setGymPage).toHaveBeenCalledTimes(1);
    expect(api.setGymPage.mock.calls[0][1]).toMatchObject({ look: 'comic' });
  });

  it.each([
    ['X-ray', 'xray', 'xray/studio/1-wide.webp'],
    ['Paper cutouts', 'cutouts', 'cutouts/studio/1.webp'],
    ['Pull-back', 'pull', 'pull/studio/1-wide.webp'],
    ['Flyover', 'flyover', 'flyover/studio/place-wide.webp'],
    ['3D gallery', 'gallery', 'gallery/studio/1-wide.webp'],
    ['Liquid', 'liquid', null],
    ['Dots', 'dots', null],
  ])('%s (Q13-b and Q13-c): drawn at once with the pictures for the business’s own kind, and kept by Save', async (name, key, picture) => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    api.setGymPage.mockImplementation((_gym, body) => Promise.resolve({ data: { page: { ...PAGE, ...body } } }));
    drawPage({ orgType: 'studio' });
    await screen.findByRole('radiogroup', { name: 'Look' });
    fireEvent.click(look(name));
    expect(frame().querySelector('.pg-in').className).toContain(`pg-${key}`);
    const stage = within(frame()).getByTestId('stage');
    if (picture !== null) expect([...stage.querySelectorAll('img')].map((img) => img.getAttribute('src'))).toContainEqual(expect.stringContaining(`/${picture}`));
    else expect(stage.querySelector('.pg-flow, .pg-field').getAttribute('style')).toContain(`/${key}/studio/wide-${key === 'dots' ? 'figure' : 'shape'}.webp`);
    save();
    await screen.findByText(SAVED_OFF);
    expect(api.setGymPage.mock.calls[0][1]).toMatchObject({ look: key });
  });

  // Q14-b, and its review: with the line or its wiring gone, every test here stayed green.
  it.each([
    ['in the panel beside the website', { ...PAGE, look: 'comic' }, () => screen.findByRole('radiogroup', { name: 'Look' })],
    [
      'at the look question of a first website',
      { ...PAGE, look: 'comic', setUp: false },
      async () => {
        await screen.findByTestId('page-frame');
        for (let i = 0; i < 20 && screen.queryByText('Pick a look') === null; i += 1) press(screen.queryByRole('button', { name: 'Skip' }) === null ? 'Start' : 'Skip');
      },
    ],
  ])('on a device set to less motion, %s: a line says why Comic stands still, and Show it moving moves the website there', async (_, page, reach) => {
    vi.stubGlobal('matchMedia', (query) => ({ matches: query.includes('prefers-reduced-motion'), addEventListener: () => {}, removeEventListener: () => {} }));
    try {
      api.getGymPage.mockResolvedValue({ data: { page } });
      drawPage();
      await reach();
      const motion = () => frame().querySelector('.pg-in').dataset.motion;
      expect(within(screen.getByTestId('still-here')).getByText(/^This device is set to less motion, so Comic stays still here\./)).toBeTruthy();
      // The website is marked a moment after it is first drawn.
      await waitFor(() => expect(motion()).toBe('off'));
      press('Show it moving');
      expect(motion()).toBe('on');
      press('Keep it still');
      expect(motion()).toBe('off');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  // Q13-d's review: once Drive could not be drawn, every moving design picked after it stood still, and nothing said why.
  it('a 3D place that does not come: a line says so with Try again, and the next design picked moves', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    drawPage();
    await screen.findByRole('radiogroup', { name: 'Look' });
    const motion = () => frame().querySelector('.pg-in').dataset.motion;
    fireEvent.click(look('Drive'));
    expect(motion()).toBe('on');
    expect(screen.queryByTestId('still-here')).toBeNull();
    const line = await screen.findByText(/^Drive could not be shown moving on this device/, {}, { timeout: 8000 });
    expect(line).toBeTruthy();
    expect(motion()).toBe('off');
    press('Try again');
    expect(motion()).toBe('on');
    expect(screen.queryByTestId('still-here')).toBeNull();
    await screen.findByText(/^Drive could not be shown moving on this device/, {}, { timeout: 8000 });
    fireEvent.click(look('Comic'));
    expect(motion()).toBe('on');
    expect(screen.queryByTestId('still-here')).toBeNull();
  }, 20_000);

  it('Cancel changes puts back the saved look and colour', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, look: 'calm', colour: 'teal' } } });
    drawPage();
    await screen.findByRole('radiogroup', { name: 'Look' });
    expect(look('Calm').getAttribute('aria-checked')).toBe('true');
    fireEvent.click(colour('Pink'));
    press('Cancel changes');
    expect(colour('Teal').getAttribute('aria-checked')).toBe('true');
    expect(api.setGymPage).not.toHaveBeenCalled();
  });

  it('the website is drawn at a phone’s width or a computer’s', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    drawPage();
    await screen.findByTestId('page-frame');
    expect(frame().dataset.size).toBe('computer');
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Screen' })).getByRole('radio', { name: 'Phone' }));
    expect(frame().dataset.size).toBe('phone');
  });
});

describe('the headline (Q3)', () => {
  it('is drawn at once as the big line, with the name over it; an empty one leaves the name alone; sent tidied with Save', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    api.setGymPage.mockImplementation((_gym, body) => Promise.resolve({ data: { page: { ...PAGE, ...body } } }));
    drawPage();
    const top = await open('top');
    expect(within(frame()).getByRole('heading', { level: 1 }).textContent).toBe('Canal Street Gym');
    fireEvent.change(within(top).getByLabelText('Headline'), { target: { value: '  Strength   in Leeds ' } });
    expect(within(frame()).getByRole('heading', { level: 1 }).textContent).toBe('Strength in Leeds');
    expect(within(frame()).getByText('Canal Street Gym', { selector: '.pg-kicker' })).toBeTruthy();
    // Ideas are the business's own kind's, its town filled in; the one in the box is ticked.
    fireEvent.click(within(top).getByRole('button', { name: 'A fully equipped gym in Leeds' }));
    expect(within(top).getByRole('button', { name: 'A fully equipped gym in Leeds' }).getAttribute('aria-pressed')).toBe('true');
    save();
    await screen.findByText(SAVED_OFF);
    expect(api.setGymPage.mock.calls[0][1]).toMatchObject({ headline: 'A fully equipped gym in Leeds' });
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

describe('memberships on the website (Q1)', () => {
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
    expect(within(box).getByText('Visitors send their details and pay at the front desk.')).toBeTruthy();
    fireEvent.change(within(await open('about')).getByLabelText('About us'), { target: { value: 'Open late.' } });
    save();
    await screen.findByText(SAVED_OFF);
    expect(api.setGymPage.mock.calls[0][1]).not.toHaveProperty('shownMemberships');

    cleanup();
    api.setGymPage.mockClear();
    drawPage(OWNER);
    box = await open('memberships');
    fireEvent.click(tick('7-day trial', box));
    fireEvent.click(tick('Gold Monthly', box));
    expect(api.setGymPage).not.toHaveBeenCalled();
    save();
    await screen.findByText(SAVED_OFF);
    expect(api.setGymPage.mock.calls[0][1]).toEqual({ shown: false, shownWas: false, headline: '', about: '', facilities: [], ownFacilities: [], shownMemberships: [TRIAL] });
  });

  it('a line archived elsewhere: the save is refused in words, and the website keeps only lines that still exist', async () => {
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
    expect(screen.queryByRole('button', { name: 'Save for later' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel changes' })).toBeNull();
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

describe('photos, each in its own part (20c-iv-b; Q3)', () => {
  const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const NEW = '12121212-1212-4121-8121-121212121212';
  const photo = (id, place) => ({ id, width: 800, height: 600, place, uploadKey: `key-${id}` });
  const withPhotos = (photos, over = {}) => ({ ...PAGE, about: 'Open late.', facilities: ['showers'], photos, ...over });
  const pick = (box, label, ...names) =>
    fireEvent.change(within(box).getByLabelText(label), { target: { files: names.map((name) => new File(['x'], name, { type: 'image/jpeg' })) } });

  it('a photo is drawn in its own part at once; nothing is sent until Save; then removed, moved, added and ordered, each to its place', async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: withPhotos([photo(A, 'main'), photo(B, 'facilities'), photo(C, 'facilities')]) } });
    api.removeGymPagePhoto.mockResolvedValue({ data: { photos: [] } });
    api.addGymPagePhoto.mockResolvedValue({ data: { photo: { id: NEW, width: 2000, height: 1500, place: 'facilities', uploadKey: 'key-front-desk.jpg' } } });
    api.orderGymPagePhotos.mockResolvedValue({ data: { photos: [] } });
    drawPage();
    const box = await open('facilities');
    expect(within(box).getByText('2 of 3 photos')).toBeTruthy();
    expect(within(box).getByRole('img', { name: 'Photo 1 of 2' }).getAttribute('src')).toContain(`/v1/orgs/${GYM}/page/photos/${B}`);
    // On the website: the big one at the top, the two in Facilities.
    expect(within(frame()).getByRole('img', { name: 'The big photo at the top' }).getAttribute('src')).toContain(A);
    expect(within(within(frame()).getByRole('list', { name: 'Facilities photos' })).getAllByRole('img')).toHaveLength(2);

    // Photo 2 made the big one: the big one before takes its place in Facilities, so no part has more than it shows.
    fireEvent.click(within(box).getByRole('button', { name: 'Make photo 2 the big photo at the top' }));
    expect(within(frame()).getByRole('img', { name: 'The big photo at the top' }).getAttribute('src')).toContain(C);
    expect(within(box).getByRole('img', { name: 'Photo 1 of 2' }).getAttribute('src')).toContain(A);
    fireEvent.click(within(box).getByRole('button', { name: 'Remove photo 2' }));
    pick(box, 'Choose photos for Facilities', 'front-desk.jpg');
    await within(box).findByText('Not saved');
    fireEvent.click(within(box).getByRole('button', { name: 'Move photo 2 earlier' }));
    expect(within(box).getByRole('img', { name: 'Photo 1 of 2' }).getAttribute('src')).toBe('blob:front-desk.jpg');
    expect(api.removeGymPagePhoto).not.toHaveBeenCalled();
    expect(api.addGymPagePhoto).not.toHaveBeenCalled();
    expect(api.orderGymPagePhotos).not.toHaveBeenCalled();

    api.getGymPage.mockResolvedValue({ data: { page: withPhotos([photo(NEW, 'facilities'), photo(C, 'main'), photo(A, 'facilities')]) } });
    save();
    await screen.findByText(SAVED_OFF);
    expect(api.setGymPage).not.toHaveBeenCalled();
    expect(api.removeGymPagePhoto).toHaveBeenCalledTimes(1);
    expect(api.removeGymPagePhoto).toHaveBeenCalledWith(GYM, B);
    // The kept ones in their new places first, so the new one fits where it goes; then the new one; then the order.
    expect(api.orderGymPagePhotos.mock.calls[0]).toEqual([
      GYM,
      [
        { id: C, place: 'main' },
        { id: A, place: 'facilities' },
      ],
    ]);
    expect(api.addGymPagePhoto).toHaveBeenCalledWith(GYM, 'b64-front-desk.jpg', 'key-front-desk.jpg', 'facilities', null);
    expect(api.orderGymPagePhotos.mock.calls[1]).toEqual([
      GYM,
      [
        { id: NEW, place: 'facilities' },
        { id: C, place: 'main' },
        { id: A, place: 'facilities' },
      ],
    ]);
    const order = (fn, i = 0) => fn.mock.invocationCallOrder[i];
    expect(order(api.removeGymPagePhoto)).toBeLessThan(order(api.orderGymPagePhotos));
    expect(order(api.orderGymPagePhotos)).toBeLessThan(order(api.addGymPagePhoto));
    expect(order(api.addGymPagePhoto)).toBeLessThan(order(api.orderGymPagePhotos, 1));
    expect(screen.queryByText('Not saved')).toBeNull();
  });

  // Kd, at Q13-a's click-through: "no pic can be added in faq?", and of a photo there, "it should adjust it self to sizes".
  it('an empty FAQ says what puts it on the website, and with a photo and no question it is on it', async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: withPhotos([photo(A, 'main')], { look: 'comic', questions: [] }) } });
    drawPage();
    const box = await open('faq');
    const line = 'No questions yet. Visitors don’t see this part until you add one or add a photo.';
    expect(within(frame()).getByText(line)).toBeTruthy();
    pick(box, 'Choose photos for FAQ', 'car-park.jpg');
    expect(await within(frame()).findByRole('img', { name: 'FAQ, photo 1 of 1' })).toBeTruthy();
    expect(within(frame()).queryByText(line)).toBeNull();
  });

  it('FAQ takes photos: drawn whole at their own shape before Save, then sent to FAQ', async () => {
    const questions = [{ question: 'Is there parking?', answer: 'Yes, behind the gym.' }];
    api.getGymPage.mockResolvedValueOnce({ data: { page: withPhotos([photo(A, 'main')], { look: 'comic', questions }) } });
    api.addGymPagePhoto.mockResolvedValue({ data: { photo: { id: NEW, width: 1000, height: 2000, place: 'faq', uploadKey: 'key-car-park.jpg' } } });
    drawPage();
    const box = await open('faq');
    expect(within(box).getByText('Optional. Up to 3 photos of what people ask about. No photos? Leave this empty.')).toBeTruthy();
    pick(box, 'Choose photos for FAQ', 'car-park.jpg');
    const drawnPic = await within(frame()).findByRole('img', { name: 'FAQ, photo 1 of 1' });
    Object.defineProperties(drawnPic, { naturalWidth: { value: 1000 }, naturalHeight: { value: 2000 } });
    fireEvent.load(drawnPic);
    expect(drawnPic.closest('li').style.getPropertyValue('--r')).toBe('0.5');
    expect(api.addGymPagePhoto).not.toHaveBeenCalled();
    api.getGymPage.mockResolvedValue({ data: { page: withPhotos([photo(A, 'main'), photo(NEW, 'faq')], { look: 'comic', questions }) } });
    save();
    await screen.findByText(SAVED_OFF);
    expect(api.addGymPagePhoto).toHaveBeenCalledWith(GYM, 'b64-car-park.jpg', 'key-car-park.jpg', 'faq', null);
  });

  it('a part holds three: Add photos cannot be pressed then, and photos picked past three are said and left out', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: withPhotos([photo(A, 'about'), photo(B, 'about')]) } });
    drawPage();
    const box = await open('about');
    pick(box, 'Choose photos for About us', 'one.jpg', 'two.jpg', 'three.jpg');
    expect((await within(box).findByRole('alert')).textContent).toBe('About us shows up to 3 photos, so 2 photos were not added.');
    expect(within(box).getByText('3 of 3 photos')).toBeTruthy();
    expect(within(box).getByRole('button', { name: 'Add photos' }).disabled).toBe(true);
    // Another part's room is its own.
    const facilities = await open('facilities');
    expect(within(facilities).getByRole('button', { name: 'Add photos' }).disabled).toBe(false);
  });

  // Kd, 2026-12-24: "the business should have a option to upload their picture specifically for the wheel".
  it('3D gallery’s wheel takes the business’s own photos: from the look to its box, on the wheel at once, and sent by Save', async () => {
    const { preparePagePhoto } = await import('./gymPagePhotos');
    api.getGymPage.mockResolvedValueOnce({ data: { page: withPhotos([photo(A, 'main')], { look: 'gallery' }) } });
    api.addGymPagePhoto.mockResolvedValue({ data: { photo: { id: NEW, width: 1600, height: 900, place: 'wheel', uploadKey: 'key-rack.jpg' } } });
    drawPage();
    const onWheel = () => [...frame().querySelectorAll('.pg-ring [data-photo]')].map((el) => el.dataset.photo);
    fireEvent.click(await screen.findByRole('button', { name: 'Add photos to the wheel' }));
    const box = screen.getByRole('group', { name: 'Change the top of your website' });
    expect(within(box).getByText('Optional. Up to 10 photos that go round at the top of your website. Until you add 5, our pictures fill the rest of the wheel.')).toBeTruthy();
    expect(onWheel()).toEqual([]);
    pick(box, 'Choose photos for the wheel', 'rack.jpg');
    await waitFor(() => expect(onWheel()).toEqual(['new-rack.jpg']));
    expect(preparePagePhoto.mock.calls.at(-1).slice(0, 3)).toEqual([expect.any(File), expect.anything(), 'wheel']);
    expect(within(box).queryByRole('button', { name: /the big photo at the top/ })).toBeNull();
    expect(api.addGymPagePhoto).not.toHaveBeenCalled();
    api.getGymPage.mockResolvedValue({ data: { page: withPhotos([photo(A, 'main'), photo(NEW, 'wheel')], { look: 'gallery' }) } });
    save();
    await screen.findByText(SAVED_OFF);
    expect(api.addGymPagePhoto).toHaveBeenCalledWith(GYM, 'b64-rack.jpg', 'key-rack.jpg', 'wheel', null);
  });

  it('the wheel holds ten; one more is said there and left out, and the big photo’s box says nothing of it', async () => {
    const nine = Array.from({ length: 9 }, (_, i) => photo(`88888888-8888-4888-8888-${String(i).padStart(12, '0')}`, 'wheel'));
    api.getGymPage.mockResolvedValue({ data: { page: withPhotos(nine, { look: 'gallery' }) } });
    drawPage();
    const box = await open('top');
    pick(box, 'Choose photos for the wheel', 'ten.jpg', 'eleven.jpg');
    await waitFor(() => expect(within(box).getAllByRole('alert').map((el) => el.textContent)).toEqual(['Your website shows up to 10 of these photos, so 1 photo was not added.']));
    expect(within(box).getByText('10 of 10 photos')).toBeTruthy();
    expect(within(box).getByRole('button', { name: 'Add photos' }).disabled).toBe(true);
  });

  it('in another look the wheel’s photos are kept, not drawn, and their box says when visitors see them', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: withPhotos([photo(A, 'main'), photo(B, 'wheel')], { look: 'gallery' }) } });
    api.setGymPage.mockImplementation((_gym, body) => Promise.resolve({ data: { page: { ...withPhotos([photo(A, 'main'), photo(B, 'wheel')]), ...body } } }));
    drawPage();
    fireEvent.click(within(await screen.findByRole('radiogroup', { name: 'Look' })).getByRole('radio', { name: /^Bold/ }));
    expect(screen.queryByTestId('wheel-line')).toBeNull();
    expect(frame().innerHTML).not.toContain(B);
    const box = await open('top');
    expect(within(box).getByText('Visitors don\'t see these photos now. They show only when your look is 3D gallery, Showroom or Drive.')).toBeTruthy();
    save();
    await screen.findByText(SAVED_OFF);
    expect(api.removeGymPagePhoto).not.toHaveBeenCalled();
    // A look without a wheel, and no photos kept for one, has no box for them.
    cleanup();
    api.getGymPage.mockResolvedValue({ data: { page: withPhotos([photo(A, 'main')]) } });
    drawPage();
    expect(within(await open('top')).queryByText('Photos for the wheel')).toBeNull();
  });

  // The same day, of Dots: "dot are not moving when moving over fo rthe header part". The Change button took the mouse in every style.
  it.each([
    ['X-ray', () => frame().querySelector('.pg-lens').dataset.open === 'yes'],
    ['Paper cutouts', () => frame().querySelector('.pg-float').style.translate !== ''],
    ['3D gallery', () => /rotateY\((?!0\.00)/.test(frame().querySelector('.pg-ring').style.transform)],
  ])('%s follows the mouse in Your website too, under the Change button, and a press there still opens the box', async (name, follows) => {
    // This browser lays nothing out: every box is given a size.
    const size = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 800, bottom: 400, width: 800, height: 400, x: 0, y: 0 });
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    drawPage();
    fireEvent.click(within(await screen.findByRole('radiogroup', { name: 'Look' })).getByRole('radio', { name: new RegExp(`^${name}`) }));
    const over = within(frame()).getByRole('button', { name: 'Change the top of your website' });
    const mouse = (type, clientX) => {
      const e = new MouseEvent(type, { bubbles: true, clientX, clientY: 0, button: 0, buttons: type === 'pointerup' ? 0 : 1 });
      Object.defineProperty(e, 'pointerType', { value: 'mouse' });
      Object.defineProperty(e, 'isPrimary', { value: true });
      fireEvent(over, e);
    };
    expect(follows()).toBe(false);
    mouse('pointerdown', 300);
    mouse('pointermove', 380);
    await waitFor(() => expect(follows()).toBe(true));
    mouse('pointerup', 380);
    size.mockRestore();
    fireEvent.click(over);
    expect(screen.getByRole('group', { name: 'Change the top of your website' })).toBeTruthy();
  });

  it('a new big photo takes the old one’s place in one press', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: withPhotos([photo(A, 'main')]) } });
    drawPage();
    const top = await open('top');
    expect(within(top).getByRole('button', { name: 'Change photo' })).toBeTruthy();
    pick(top, 'Choose the big photo', 'new-floor.jpg');
    await waitFor(() => expect(within(frame()).getByRole('img', { name: 'The big photo at the top' }).getAttribute('src')).toBe('blob:new-floor.jpg'));
    expect(within(top).getAllByRole('img', { name: 'The big photo' })).toHaveLength(1);
  });

  it('a hidden part keeps its photos for the business, and none of them is drawn on the website', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: withPhotos([photo(A, 'main'), photo(B, 'about')]) } });
    drawPage();
    await open('about');
    expect(within(frame()).getByRole('img', { name: 'About us, photo 1 of 1' })).toBeTruthy();
    press('Hide this part');
    expect(within(frame()).queryByRole('img', { name: /About us/ })).toBeNull();
    expect(within(frame()).getByRole('img', { name: 'The big photo at the top' })).toBeTruthy();
    press('Show About us');
    expect(within(frame()).getByRole('img', { name: 'About us, photo 1 of 1' })).toBeTruthy();
  });

  it('a refused photo leaves what was saved on screen, and the photos not yet sent to try again', async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: withPhotos([photo(A, 'about')]) } });
    api.addGymPagePhoto
      .mockResolvedValueOnce({ data: { photo: { id: NEW, width: 2000, height: 1500, place: 'about', uploadKey: 'key-one.jpg' } } })
      .mockRejectedValueOnce({ response: { status: 409, data: { error: 'photos_full', message: 'About us shows up to 3 photos. Remove one to add another.' } } });
    drawPage();
    const box = await open('about');
    pick(box, 'Choose photos for About us', 'one.jpg', 'two.jpg');
    await within(box).findAllByText('Not saved');
    // The server keeps "one.jpg" under the key it was sent with.
    api.getGymPage.mockResolvedValue({ data: { page: withPhotos([photo(A, 'about'), { ...photo(NEW, 'about'), uploadKey: 'key-one.jpg' }]) } });
    save();
    await screen.findByText('About us shows up to 3 photos. Remove one to add another.');
    expect(within(box).getAllByRole('img')).toHaveLength(3);
    expect(within(box).getAllByText('Not saved')).toHaveLength(1);
    expect(within(box).getByRole('img', { name: 'Photo 3 of 3' }).getAttribute('src')).toBe('blob:two.jpg');
  });

  it('a photo kept whose reply was lost is shown once, as saved, and never sent again (review L3)', async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: withPhotos([photo(A, 'facilities')]) } });
    // The server kept "one.jpg", and the phone's network lost its reply.
    api.addGymPagePhoto.mockRejectedValueOnce(new Error('Network Error'));
    drawPage();
    const box = await open('facilities');
    pick(box, 'Choose photos for Facilities', 'one.jpg', 'two.jpg');
    await within(box).findAllByText('Not saved');
    const kept = { ...photo(NEW, 'facilities'), uploadKey: 'key-one.jpg' };
    api.getGymPage.mockResolvedValue({ data: { page: withPhotos([photo(A, 'facilities'), kept]) } });
    save();
    await waitFor(() => expect(within(box).getAllByRole('img')).toHaveLength(3));
    expect(within(box).getAllByText('Not saved')).toHaveLength(1);
    expect(within(box).getByRole('img', { name: 'Photo 2 of 3' }).getAttribute('src')).toContain(`/page/photos/${NEW}`);
    expect(within(box).getByRole('img', { name: 'Photo 3 of 3' }).getAttribute('src')).toBe('blob:two.jpg');
    // Save again sends only the one not kept, under its own key, to its place.
    api.addGymPagePhoto.mockReset();
    api.addGymPagePhoto.mockResolvedValue({ data: { photo: { ...photo(B, 'facilities'), uploadKey: 'key-two.jpg' } } });
    api.getGymPage.mockResolvedValue({ data: { page: withPhotos([photo(A, 'facilities'), kept, { ...photo(B, 'facilities'), uploadKey: 'key-two.jpg' }]) } });
    save();
    await screen.findByText(SAVED_OFF);
    expect(api.addGymPagePhoto).toHaveBeenCalledTimes(1);
    expect(api.addGymPagePhoto).toHaveBeenCalledWith(GYM, 'b64-two.jpg', 'key-two.jpg', 'facilities', null);
  });

  it('while photos are being made ready, nothing else on the website can be changed, Cancel changes included (review L7)', async () => {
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
    const box = await open('facilities');
    fireEvent.click(tick('Showers', box));
    pick(box, 'Choose photos for Facilities', 'slow.jpg');
    await within(box).findByText('Getting photos ready…');
    expect(screen.getByRole('button', { name: 'Cancel changes' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Publish' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Hide this part' }).disabled).toBe(true);
    finish();
    await within(box).findByText('Not saved');
    expect(screen.getByRole('button', { name: 'Cancel changes' }).disabled).toBe(false);
    // What was ticked before the photo is still ticked: nothing was undone behind the wait.
    expect(tick('Showers', box).getAttribute('aria-checked')).toBe('true');
  });

  it('says which photos could not be opened, and adds the rest', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    drawPage();
    const box = await open('about');
    pick(box, 'Choose photos for About us', 'IMG_2041.heic', 'squat-rack.jpg');
    expect((await within(box).findByRole('alert')).textContent).toBe("We couldn't open “IMG_2041.heic”. Choose a JPEG, PNG or WebP photo.");
    await waitFor(() => expect(within(box).getAllByRole('img')).toHaveLength(1));
  });

  it('every photo is shown whole at its own shape, and a tap opens it full size, a new one before Save too (Kd, click-throughs)', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: withPhotos([photo(A, 'facilities'), photo(B, 'facilities')]) } });
    drawPage();
    const box = await open('facilities');
    pick(box, 'Choose photos for Facilities', 'front-desk.jpg');
    await within(box).findByText('Not saved');
    for (const img of within(box).getAllByRole('img')) {
      // Its own shape (Kd, 2026-12-10: "it should adjust to pic"): sized by itself, never trimmed or set in a box of another shape.
      expect(img.className).toContain('w-auto h-auto');
      expect(img.className.split(' ').filter((one) => /^(object-|w-full$|h-full$)/.test(one))).toEqual([]);
      expect(img.closest('button').getAttribute('style') ?? '').not.toMatch(/aspect-ratio|background/);
    }
    fireEvent.click(within(box).getByRole('button', { name: 'Open photo 3 of 3 full size' }));
    const viewer = screen.getByRole('dialog', { name: 'Facilities, photo 3 of 3' });
    expect(within(viewer).getByRole('img').getAttribute('src')).toBe('blob:front-desk.jpg');
    fireEvent.click(within(viewer).getByRole('button', { name: 'Next photo' }));
    expect(within(screen.getByRole('dialog', { name: 'Facilities, photo 1 of 3' })).getByRole('img').getAttribute('src')).toContain(`/page/photos/${A}`);
    expect(document.activeElement.getAttribute('aria-label')).toBe('Close');
    fireEvent.keyDown(document.activeElement, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: /photo/ })).toBeNull();
    expect(screen.queryByText(LEAVE_LINE)).toBeNull();
    // Still on the part's box, and nothing was sent.
    expect(screen.getByRole('group', { name: 'Change facilities' })).toBeTruthy();
    expect(api.addGymPagePhoto).not.toHaveBeenCalled();
  });
});

describe('the logo (Q2), at the top of the website', () => {
  const LOGO = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const NEXT = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  const pickLogo = (box, name, type = 'image/png') => fireEvent.change(within(box).getByLabelText('Choose a logo'), { target: { files: [new File(['x'], name, { type })] } });
  const logoImg = (box) => within(box).queryByRole('img', { name: 'Canal Street Gym logo' });

  it('no logo: the name in its place; a picked logo waits for Save, then is sent once and shown from the server', async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, logo: null } } });
    api.setGymPageLogo.mockResolvedValue({ data: { logo: { id: LOGO } } });
    drawPage();
    const box = await open('top');
    expect(within(box).getByText('No logo yet. Your website shows your name.')).toBeTruthy();
    expect(within(box).queryByRole('button', { name: 'Remove logo' })).toBeNull();

    pickLogo(box, 'harbour.png');
    await within(box).findByText('Not saved');
    expect(logoImg(box).getAttribute('src')).toBe('blob:harbour.png');
    // The website's own bar shows it before Save.
    expect(within(frame()).getAllByRole('img', { name: 'Canal Street Gym logo' }).map((img) => img.getAttribute('src'))).toContain('blob:harbour.png');
    expect(within(box).getByRole('button', { name: 'Change logo' })).toBeTruthy();
    expect(api.setGymPageLogo).not.toHaveBeenCalled();

    api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, logo: { id: LOGO } } } });
    save();
    await screen.findByText(SAVED_OFF);
    expect(api.setGymPageLogo).toHaveBeenCalledTimes(1);
    expect(api.setGymPageLogo).toHaveBeenCalledWith(GYM, 'b64-harbour.png', null);
    expect(api.setGymPage).not.toHaveBeenCalled();
    expect(api.removeGymPageLogo).not.toHaveBeenCalled();
    expect(within(box).queryByText('Not saved')).toBeNull();
    expect(logoImg(box).getAttribute('src')).toContain(`/v1/orgs/${GYM}/page/logo/${LOGO}`);
    expect(screen.queryByRole('button', { name: 'Save for later' })).toBeNull();
  });

  it('Remove logo takes it off on Save, and the name shows in its place', async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, logo: { id: LOGO } } } });
    api.removeGymPageLogo.mockResolvedValue({ data: { logo: null } });
    drawPage();
    const box = await open('top');
    await waitFor(() => expect(logoImg(box)).toBeTruthy());
    fireEvent.click(within(box).getByRole('button', { name: 'Remove logo' }));
    expect(logoImg(box)).toBeNull();
    // The website still shows it until Save, so the box says what Save will do, never "No logo yet".
    expect(within(box).getByText('Not saved')).toBeTruthy();
    expect(within(box).getByText('Your logo will be removed when you save. Your website will then show your name.')).toBeTruthy();
    expect(within(box).queryByText('No logo yet. Your website shows your name.')).toBeNull();
    expect(api.removeGymPageLogo).not.toHaveBeenCalled();

    api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, logo: null } } });
    save();
    await screen.findByText(SAVED_OFF);
    expect(api.removeGymPageLogo).toHaveBeenCalledWith(GYM);
    expect(api.setGymPageLogo).not.toHaveBeenCalled();
    expect(within(box).getByRole('button', { name: 'Choose logo' })).toBeTruthy();
    expect(within(box).queryByText('Not saved')).toBeNull();
    expect(within(box).getByText('No logo yet. Your website shows your name.')).toBeTruthy();
  });

  it('a new logo chosen over the saved one can be dropped for the saved one, the rest kept; Remove then removes the saved one', async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, logo: { id: LOGO } } } });
    drawPage();
    fireEvent.change(within(await open('about')).getByLabelText('About us'), { target: { value: 'Open early.' } });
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
    expect(within(box).getByText('Your logo will be removed when you save. Your website will then show your name.')).toBeTruthy();
    api.setGymPage.mockImplementation((_gym, body) => Promise.resolve({ data: { page: { ...PAGE, ...body } } }));
    api.removeGymPageLogo.mockResolvedValue({ data: { logo: null } });
    api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, about: 'Open early.', logo: null } } });
    save();
    await screen.findByText(SAVED_OFF);
    expect(api.setGymPage).toHaveBeenCalledWith(GYM, expect.objectContaining({ about: 'Open early.' }));
    expect(api.removeGymPageLogo).toHaveBeenCalledWith(GYM);
    expect(api.setGymPageLogo).not.toHaveBeenCalled();
  });

  it('a new logo on a website with none has no Keep the saved logo: Remove drops the choice', async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, logo: null } } });
    drawPage();
    const box = await open('top');
    pickLogo(box, 'harbour.png');
    await within(box).findByText('Not saved');
    expect(within(box).queryByRole('button', { name: 'Keep the saved logo' })).toBeNull();
    fireEvent.click(within(box).getByRole('button', { name: 'Remove logo' }));
    expect(within(box).queryByText('Not saved')).toBeNull();
    expect(within(box).getByText('No logo yet. Your website shows your name.')).toBeTruthy();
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
    expect(screen.queryByRole('button', { name: 'Save for later' })).toBeNull();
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
    api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, logo: { id: LOGO } } } });
    save();
    await screen.findByText("We couldn't read this logo. Choose another file, or save it again and choose it.");
    expect(within(box).getByText('Not saved')).toBeTruthy();
    expect(logoImg(box).getAttribute('src')).toBe('blob:harbour.png');

    api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, logo: { id: NEXT } } } });
    save();
    await screen.findByText(SAVED_OFF);
    expect(api.setGymPageLogo).toHaveBeenCalledTimes(2);
    expect(logoImg(box).getAttribute('src')).toContain(`/page/logo/${NEXT}`);
  });

  it("a tap on the logo opens it full size on the website's own light colour, a new one before Save too (Kd, click-through)", async () => {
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
    // Never dark on dark: the light colour the website itself draws it on.
    expect(shown.parentElement.style.background).toBe('rgb(246, 245, 242)');
    expect(PUBLIC_PAGE_BACKGROUND).toBe('#F6F5F2');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Canal Street Gym logo' })).toBeNull();
    // The box is still open, the logo as it was.
    expect(screen.getByRole('group', { name: 'Change the top of your website' })).toBeTruthy();

    pickLogo(box, 'harbour.png');
    await within(box).findByText('Not saved');
    fireEvent.click(within(box).getByRole('button', { name: 'Open your logo full size' }));
    expect(within(screen.getByRole('dialog', { name: 'Canal Street Gym logo' })).getByRole('img', { name: 'Canal Street Gym logo' }).getAttribute('src')).toBe('blob:harbour.png');
  });

  it('no logo: nothing to tap, and the line does not offer it', async () => {
    api.getGymPage.mockResolvedValueOnce({ data: { page: { ...PAGE, logo: null } } });
    drawPage();
    const box = await open('top');
    expect(within(box).getByText('No logo yet. Your website shows your name.')).toBeTruthy();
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
    expect(within(box).getByText('Source: Social media')).toBeTruthy();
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

describe('the coaches and the classes (Q11)', () => {
  const SAM_USER = '88888888-1111-4888-8888-888888888888';
  const KIM_USER = '88888888-2222-4888-8888-888888888888';
  const SAM_ID = '88888888-3333-4888-8888-888888888888';
  const JO_ID = '88888888-4444-4888-8888-888888888888';
  const SAM_PHOTO = '88888888-5555-4888-8888-888888888888';
  const SAM = { id: SAM_ID, staffUserId: SAM_USER, name: 'Sam O.', role: 'Head coach', words: '', agreed: true, version: 2, onStaff: true };
  const JO = { id: JO_ID, staffUserId: null, name: 'Jo', role: '', words: '', agreed: true, version: 1, onStaff: true };
  const one = (over) => ({ day: '2027-01-11', startMinute: 1080, minutes: 45, name: 'Spin', cancelled: false, online: false, coachUserId: SAM_USER, ...over });
  const SAVED = {
    ...PAGE,
    shown: true,
    parts: ['about', 'classes', 'coaches', 'hours'],
    coaches: [SAM, JO],
    staff: [{ userId: KIM_USER, name: 'Kim Lee' }],
    timetable: { today: '2027-01-11', clockFormat: '24h', cutDays: [], kinds: [], classes: [one({})] },
    photos: [{ id: SAM_PHOTO, width: 800, height: 600, place: `coach:${SAM_ID}`, uploadKey: '88888888-6666-4888-8888-888888888888' }],
  };
  const refused = () => Object.assign(new Error('409'), { response: { status: 409, data: { error: 'coaches_changed', message: COACH_WORDS.changed } } });

  it('the worst thing: somebody who left the staff is said so and not on the website, nor named on the timetable, though ticked', async () => {
    const LEFT = { ...SAVED, coaches: [{ ...SAM, onStaff: false }, JO] };
    api.getGymPage.mockResolvedValue({ data: { page: LEFT } });
    drawPage();
    await screen.findByTestId('page-frame');
    expect(within(frame()).queryByText('Sam O.')).toBeNull();
    expect(within(frame()).queryByText(/with Sam O\./)).toBeNull();
    expect(within(frame()).getByRole('heading', { level: 3, name: 'Jo' })).toBeTruthy();
    const box = await open('coaches');
    expect(within(box).getByText('Not shown: no longer on your staff.')).toBeTruthy();
    // Still named in its list as who they were, so nobody else is put in their place by a press nobody made.
    expect(within(box).getByLabelText('Who Sam O. is').value).toBe(SAM_USER);
    expect(linesOf('Who Sam O. is', within(box))).toContain('Sam O. (has left)');
    // Picked again as somebody on the staff: the tick comes off, since the agreement was the last person's.
    pickLine('Who Sam O. is', 'Kim Lee', within(box));
    expect(tick('Sam O. agreed to be on our website', box).getAttribute('aria-checked')).toBe('false');
    expect(within(frame()).getByText('Not shown')).toBeTruthy();
    expect(within(frame()).queryByText(/with Sam O\./)).toBeNull();
  });

  it('a trainer added with a photo is in the preview at once; Save asks whether they agreed, and yes puts them on the website (Kd, 2026-12-24)', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: SAVED } });
    api.setGymPage.mockImplementation(coachServer(SAVED));
    api.addGymPagePhoto.mockImplementation((_gym, _b64, uploadKey, place) => Promise.resolve({ data: { photo: { id: '99999999-9999-4999-8999-999999999999', width: 800, height: 600, place, uploadKey } } }));
    drawPage();
    await screen.findByTestId('page-frame');
    const box = await open('coaches');
    press('Add a trainer');
    expect(within(frame()).getByRole('heading', { level: 3, name: 'New trainer' })).toBeTruthy();
    fireEvent.change(within(box).getByLabelText('Name of the new trainer'), { target: { value: 'Dana' } });
    fireEvent.change(screen.getByLabelText('Choose a photo of Dana'), { target: { files: [new File(['x'], 'dana.jpg', { type: 'image/jpeg' })] } });
    await waitFor(() => expect(within(frame()).getByRole('img', { name: 'Dana' }).getAttribute('src')).toBe('blob:dana.jpg'));
    expect(within(frame()).getAllByText('Not shown')).toHaveLength(1);
    press('Save changes');
    const ask = await screen.findByRole('dialog', { name: 'Has Dana agreed to be on your website?' });
    // Nothing is saved until it is answered, and closing it saves nothing.
    expect(api.setGymPage).not.toHaveBeenCalled();
    fireEvent.click(within(ask).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog', { name: /agreed to be on your website/ })).toBeNull();
    expect(api.setGymPage).not.toHaveBeenCalled();
    press('Save changes');
    press('Yes, show them');
    await screen.findByText(SAVED_ON);
    expect(screen.queryByRole('dialog', { name: /agreed to be on your website/ })).toBeNull();
    expect(api.setGymPage.mock.calls[0][1].coaches.map((c) => [c.name, c.agreed])).toEqual([
      ['Sam O.', true],
      ['Jo', true],
      ['Dana', true],
    ]);
    expect(within(frame()).queryByText('Not shown')).toBeNull();
  });

  it('Not yet: saved without them, the foot of the panel says who is not on the website, and its button opens Trainers', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: SAVED } });
    api.setGymPage.mockImplementation(coachServer(SAVED));
    drawPage();
    await screen.findByTestId('page-frame');
    const box = await open('coaches');
    press('Add a trainer');
    fireEvent.change(within(box).getByLabelText('Name of the new trainer'), { target: { value: 'Dana' } });
    press('Save changes');
    press('Not yet');
    await waitFor(() => expect(api.setGymPage).toHaveBeenCalledTimes(1));
    expect(JSON.stringify(api.setGymPage.mock.calls[0][1])).toContain('"name":"Dana"');
    expect(JSON.stringify(api.setGymPage.mock.calls[0][1])).not.toMatch(/"name":"Dana"[^}]*"agreed":true/);
    expect(await screen.findByText('Saved. Your website is live. Dana isn’t shown until you tick that they agreed.')).toBeTruthy();
    expect(within(frame()).getByText('Not shown')).toBeTruthy();
    // Trainers is open already: the button goes to Dana's own box. From the rest of the website it opens Trainers there.
    expect(screen.queryByRole('button', { name: 'Open Trainers' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Go to Dana' })).toBeTruthy();
    press('All of your website');
    press('Open Trainers');
    fireEvent.click(tick('Dana agreed to be on our website'));
    press('Save changes');
    await screen.findByText(SAVED_ON);
    expect(screen.queryByRole('dialog', { name: /agreed to be on your website/ })).toBeNull();
  });

  it('a trainer on the website renamed to somebody else: Save says why it asks, and Not yet takes the new person off (Q11)', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: SAVED } });
    api.setGymPage.mockImplementation(coachServer(SAVED));
    drawPage();
    await screen.findByTestId('page-frame');
    const box = await open('coaches');
    fireEvent.change(within(box).getByLabelText('Name of Jo'), { target: { value: 'Ben' } });
    press('Save changes');
    const ask = await screen.findByRole('dialog', { name: 'Has Ben agreed to be on your website?' });
    expect(within(ask).getByText('You changed the name or photo after ticking that they agreed, so please check with them again.')).toBeTruthy();
    expect(api.setGymPage).not.toHaveBeenCalled();
    press('Not yet');
    expect(await screen.findByText('Saved. Your website is live. Ben isn’t shown until you tick that they agreed.')).toBeTruthy();
    expect(api.setGymPage.mock.calls[0][1].coaches.map((c) => [c.name, c.agreed])).toEqual([
      ['Sam O.', true],
      ['Ben', false],
    ]);
  });

  it('several not ticked: a tick for each, and only those ticked go on the website', async () => {
    const OFF = { ...SAVED, shown: false, coaches: [{ ...SAM, agreed: false }, { ...JO, agreed: false }] };
    api.getGymPage.mockResolvedValue({ data: { page: OFF } });
    api.setGymPage.mockImplementation(coachServer(OFF));
    drawPage();
    await screen.findByTestId('page-frame');
    // Saving for later asks nothing: nobody sees the website yet.
    press('Publish');
    const ask = await screen.findByRole('dialog', { name: 'Who has agreed to be on your website?' });
    expect(within(ask).getAllByRole('checkbox').map((one) => [one.getAttribute('aria-checked')])).toEqual([['false'], ['false']]);
    fireEvent.click(tick('Jo', ask));
    press('Publish and show 1');
    expect(await screen.findByText('Published. Your website is live. Sam O. isn’t shown until you tick that they agreed.')).toBeTruthy();
    const sent = api.setGymPage.mock.calls[0][1];
    expect(sent.coaches.map((c) => [c.name, c.agreed])).toEqual([
      ['Sam O.', false],
      ['Jo', true],
    ]);
  });

  it('Publish of a website offline, a coach changed and a photo added: one save of the coaches, then switched on, never refused', async () => {
    const OFF = { ...SAVED, shown: false };
    api.getGymPage.mockResolvedValue({ data: { page: OFF } });
    api.setGymPage.mockImplementation(coachServer(OFF));
    api.addGymPagePhoto.mockImplementation((_gym, _b64, uploadKey, place) => Promise.resolve({ data: { photo: { id: '99999999-9999-4999-8999-999999999999', width: 800, height: 600, place, uploadKey } } }));
    drawPage();
    await screen.findByTestId('page-frame');
    const box = await open('coaches');
    fireEvent.change(within(box).getByLabelText('Role of Sam O.'), { target: { value: 'Spin coach' } });
    fireEvent.change(screen.getByLabelText('Choose a photo of Jo'), { target: { files: [new File(['x'], 'jo.jpg', { type: 'image/jpeg' })] } });
    await waitFor(() => expect(within(frame()).getByRole('img', { name: 'Jo' })).toBeTruthy());
    press('Publish');
    // Jo agreed before there was a photo of them.
    press('Yes, show them');
    await screen.findByText('Published. Your website is live.');
    expect(screen.queryByText(COACH_WORDS.changed)).toBeNull();
    expect(api.setGymPage).toHaveBeenCalledTimes(2);
    expect(api.setGymPage.mock.calls[0][1]).toMatchObject({ shown: false, coaches: [{ id: SAM_ID, role: 'Spin coach', version: 2 }, { id: JO_ID, version: 1 }] });
    expect(api.setGymPage.mock.calls[1][1]).toMatchObject({ shown: true });
    expect(api.setGymPage.mock.calls[1][1]).not.toHaveProperty('coaches');
    expect(api.addGymPagePhoto.mock.calls.map((call) => call[3])).toEqual([`coach:${JO_ID}`]);
  });

  it('a coach removed goes, with their photo, asked first; Save sends them as removed, and never their photo on its own', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: SAVED } });
    api.setGymPage.mockImplementation((_gym, body) => Promise.resolve({ data: { page: { ...SAVED, ...body, coaches: [JO], photos: [] } } }));
    drawPage();
    await screen.findByTestId('page-frame');
    expect(within(frame()).getByRole('img', { name: 'Sam O.' })).toBeTruthy();
    expect(within(frame()).getByText(/with Sam O\./)).toBeTruthy();
    const box = await open('coaches');
    fireEvent.click(within(box).getByRole('button', { name: 'Remove Sam O.' }));
    expect(screen.getByText('Their name, words and photo come off your website and are deleted when you save.')).toBeTruthy();
    press('Remove');
    expect(within(frame()).queryByText('Sam O.')).toBeNull();
    expect(within(frame()).queryByRole('img', { name: 'Sam O.' })).toBeNull();
    // Kept unnamed on the timetable: the class is still on.
    expect(within(frame()).getByText('Spin', { selector: 'b' })).toBeTruthy();
    expect(within(frame()).queryByText(/with Sam O\./)).toBeNull();
    press('Save changes');
    await screen.findByText(SAVED_ON);
    expect(api.setGymPage.mock.calls[0][1]).toMatchObject({ coaches: [{ id: JO_ID, name: 'Jo' }], coachesRemoved: [SAM_ID] });
    expect(api.setGymPage.mock.calls[0][1]).not.toHaveProperty('coachesAdded');
    expect(api.removeGymPagePhoto).not.toHaveBeenCalled();
  });

  it('another window changed the coaches: Save is refused in words, theirs come in, and Save pressed again keeps both, never a tick taken off there', async () => {
    const KAI = { id: '88888888-7777-4888-8888-888888888888', staffUserId: null, name: 'Kai', role: '', words: '', agreed: true, version: 1, onStaff: true };
    // There, Kai was added and Sam's tick taken off.
    const THERE = { ...SAVED, coaches: [{ ...SAM, agreed: false, version: 3 }, JO, KAI] };
    api.getGymPage.mockResolvedValueOnce({ data: { page: SAVED } }).mockResolvedValue({ data: { page: THERE } });
    api.setGymPage.mockRejectedValueOnce(refused()).mockImplementation((_gym, body) => Promise.resolve({ data: { page: { ...THERE, ...body } } }));
    drawPage();
    await screen.findByTestId('page-frame');
    const box = await open('coaches');
    fireEvent.change(within(box).getByLabelText('Role of Jo'), { target: { value: 'Yoga teacher' } });
    press('Save changes');
    expect((await screen.findByRole('alert')).textContent).toBe(COACH_WORDS.changed);
    await waitFor(() => expect(within(frame()).getByRole('heading', { level: 3, name: 'Kai' })).toBeTruthy());
    expect(within(frame()).getByText('Yoga teacher')).toBeTruthy();
    press('Save changes');
    await screen.findByText('Saved. Your website is live. Sam O. isn’t shown until you tick that they agreed.');
    const again = api.setGymPage.mock.calls[1][1];
    expect(again).not.toHaveProperty('coachesRemoved');
    expect(again).not.toHaveProperty('coachesAdded');
    expect(again.coaches.map((c) => [c.name, c.role, c.agreed, c.version])).toEqual([
      ['Sam O.', 'Head coach', false, 3],
      ['Jo', 'Yoga teacher', true, 1],
      ['Kai', '', true, 1],
    ]);
  });

  it('the classes’ box says where the timetable comes from, with a button to Classes; no classes: a button to add one', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: SAVED } });
    drawPage({ privileges: ['org.manage', 'schedule.manage'] });
    await screen.findByTestId('page-frame');
    const box = await open('classes');
    expect(within(box).getByText('Your website shows your classes for the next 7 days, as Classes has them, and moves on automatically each day.')).toBeTruthy();
    expect(within(box).getByRole('link', { name: 'Open Classes' }).getAttribute('href')).toBe('/console/canal-street/classes');
    cleanup();
    api.getGymPage.mockResolvedValue({ data: { page: { ...SAVED, timetable: { ...SAVED.timetable, classes: [] } } } });
    drawPage({ privileges: ['org.manage', 'schedule.manage'] });
    await screen.findByTestId('page-frame');
    expect(within(frame()).getByText('No classes in the next 7 days. Visitors don’t see this part until there are some in Classes.')).toBeTruthy();
    const empty = await open('classes');
    expect(within(empty).getByRole('link', { name: 'Add a class' }).getAttribute('href')).toBe('/console/canal-street/classes?open=add');
  });
});

describe('the website on its own address, safe (Q6)', () => {
  it('the link is the website’s own address as the server sends it, with Copy link and where to put it so Google finds it', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, shown: true, address: 'https://kwazo.fyi/canal-street-gym', takenDownAt: null } } });
    drawPage();
    const link = await screen.findByLabelText('Link to your website');
    expect(link.value).toBe('https://kwazo.fyi/canal-street-gym?from=link');
    // Open is the business's own look at its website: its word keeps it out of the visits.
    expect(screen.getByRole('link', { name: 'Open' }).getAttribute('href')).toBe('https://kwazo.fyi/canal-street-gym?from=yours');
    expect(screen.getByText(/On your Google Business Profile, add it as your website, so people who search for you on Google find it\./)).toBeTruthy();
  });

  it('taken down by KWAZO: Your website says so and how to ask about it, has no Open, and keeps what is saved for when it is back', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: { ...PAGE, shown: true, address: 'https://kwazo.fyi/canal-street-gym', takenDownAt: '2026-12-12T10:00:00.000Z' } } });
    drawPage({ timezone: 'Asia/Kolkata' });
    const note = await screen.findByTestId('website-taken-down');
    expect(note.textContent).toContain("KWAZO took your website offline on 12 Dec 2026. Visitors who open its link read that the page isn't available.");
    expect(note.textContent).toContain('To find out why, or to ask for it back, email support@getkwazo.com.');
    expect(screen.queryByRole('link', { name: 'Open' })).toBeNull();
    // Never called Live while visitors see nothing.
    expect(screen.getByText('Taken down')).toBeTruthy();
    expect(screen.queryByText('Live')).toBeNull();
    expect(screen.getByText('Your website is offline: KWAZO took it down. What you save is kept for when it is back.')).toBeTruthy();
  });

  it('a Save while taken down says it stays offline, never that it is live', async () => {
    const down = { ...PAGE, shown: true, address: 'https://kwazo.fyi/canal-street-gym', takenDownAt: '2026-12-12T10:00:00.000Z' };
    api.getGymPage.mockResolvedValue({ data: { page: down } });
    api.setGymPage.mockImplementation((_gym, body) => Promise.resolve({ data: { page: { ...down, ...body } } }));
    drawPage();
    const box = await open('about');
    fireEvent.change(within(box).getByLabelText('About us'), { target: { value: 'Open early, closed late.' } });
    press('Save changes');
    expect(await screen.findByText('Saved. Your website stays offline until KWAZO puts it back.')).toBeTruthy();
    expect(screen.queryByText(/Your website is live/)).toBeNull();
  });

  it('payment details in About us are said under its box, hold Save, and the bar opens About us (Kd, 2026-12-12)', async () => {
    api.getGymPage.mockResolvedValue({ data: { page: PAGE } });
    drawPage();
    const box = await open('about');
    fireEvent.change(within(box).getByLabelText('About us'), { target: { value: 'Pay your fees to ironfit@okaxis on Google Pay.' } });
    expect(within(box).getByText('“ironfit@okaxis” looks like a UPI ID. Payment details can\'t go on your website. Members pay at your front desk or through KWAZO.')).toBeTruthy();
    expect(screen.getByText('Your website can’t be saved until a box in About us is fixed.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save for later' }).disabled).toBe(true);
    fireEvent.change(within(box).getByLabelText('About us'), { target: { value: 'We accept UPI, cards and cash at the front desk.' } });
    expect(within(box).queryByText(/looks like a UPI ID/)).toBeNull();
    expect(api.setGymPage).not.toHaveBeenCalled();
  });
});
