// A gym's own page and its form (ROADMAP 20c-iv-a).
//
// THE WORST THING THIS SCREEN COULD DO: send a person's message to the wrong gym, or
// tell them something about who a gym already has. So the first test: the form goes to
// the page's own address and nowhere else, and a sent form says only thanks. Since Q3, also:
// show a part the business hid. The server sends a hidden part empty; the page draws only the
// parts it is told to show, whatever else arrives.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const api = { getPublicGymPage: vi.fn(), sendGymEnquiry: vi.fn() };
vi.mock('../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, orgService: api };
});

const GymPublicPage = (await import('./GymPublicPage')).default;
const { PAGE_COLOURS, PAGE_LOOKS } = await import('./gymPageLooks');

const PAGE = {
  name: 'Canal Street Gym',
  city: 'Leeds',
  orgType: 'gym',
  about: 'Friendly gym by the canal.',
  facilities: ['free_weights', 'showers'],
  ownFacilities: ['Boxing ring'],
  photos: [],
  hours: { mode: 'open_24h', timezone: 'Europe/London', clockFormat: '24h', week: [], savedWeek: [], closures: [] },
  robotCheckKey: 'site-key',
};

/** Cloudflare's box, as the page sees it: `pass()` hands the page a token. */
let rendered = null;
const turnstile = {
  render: vi.fn((_el, options) => {
    rendered = options;
    return 'widget-1';
  }),
  reset: vi.fn(),
  remove: vi.fn(),
};
const pass = (token = 'tok-1') => act(() => rendered.callback(token));

beforeEach(() => {
  rendered = null;
  window.turnstile = turnstile;
  for (const fn of [...Object.values(api), ...Object.values(turnstile)]) fn.mockClear();
  api.getPublicGymPage.mockResolvedValue({ data: { page: PAGE } });
  api.sendGymEnquiry.mockResolvedValue({ data: { received: true } });
});
afterEach(() => {
  cleanup();
  delete window.turnstile;
});

const draw = (path = '/gyms/canal-street-gym') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/gyms/:slug" element={<GymPublicPage />} />
      </Routes>
    </MemoryRouter>,
  );

const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('the worst thing (Q3): a part the business hid', () => {
  const GOLD = { typeId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', name: 'Gold Monthly', description: null, ask: 'join', free: false, price: '£45.00 every month', amount: '£45.00', per: 'every month', details: [] };
  const photos = ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'].map((id) => ({ id, width: 2000, height: 1500 }));
  const ids = () => [...document.querySelectorAll('section[id^="pg-"]')].map((s) => s.id);

  it('is drawn nowhere, its words present or not: not its section, not the menu, not the top’s buttons', async () => {
    // About us, Memberships and Facilities hidden, and their words sent anyway.
    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...PAGE, memberships: [GOLD], photos, parts: ['photos'] } } });
    draw();
    const menu = await screen.findByRole('navigation', { name: 'Canal Street Gym menu' });
    expect(within(menu).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Canal Street Gym', '#pg-top'],
      ['Photos', '#pg-photos'],
      // The menu's own button: to the form, since no membership is shown.
      ['Get in touch', '#pg-contact'],
    ]);
    expect(screen.queryByText('Friendly gym by the canal.')).toBeNull();
    expect(screen.queryByText('Boxing ring')).toBeNull();
    expect(screen.queryByText('Showers')).toBeNull();
    expect(screen.queryByText('Gold Monthly')).toBeNull();
    expect(screen.queryByRole('link', { name: 'See memberships' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Join' })).toBeNull();
    expect(ids()).not.toContain('pg-about');
    expect(ids()).not.toContain('pg-memberships');
    expect(ids()).not.toContain('pg-facilities');
    // The form is still there: a visitor can always get in touch.
    expect(ids()).toContain('pg-contact');
  });

  it('nothing hidden: every part, in the order the business gave', async () => {
    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...PAGE, memberships: [GOLD], photos, parts: ['facilities', 'photos', 'memberships', 'about', 'hours'] } } });
    draw();
    await screen.findByRole('navigation', { name: 'Canal Street Gym menu' });
    expect(ids().filter((id) => id !== 'pg-top' && id !== 'pg-contact')).toEqual(['pg-facilities', 'pg-photos', 'pg-memberships', 'pg-about']);
  });
});

describe('the worst thing: the wrong gym, or telling who a gym has', () => {
  it('sends the form to the page it was filled on, and then says only thanks', async () => {
    draw();
    await screen.findByRole('heading', { name: 'Canal Street Gym' });
    expect(api.getPublicGymPage).toHaveBeenCalledWith('canal-street-gym');
    type('Name', 'Asha Rao');
    type('Email', 'asha@example.com');
    type('Message (optional)', 'Evening classes?');
    await waitFor(() => expect(rendered).not.toBeNull());
    pass('tok-1');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await screen.findByText('Thanks, Asha.');
    expect(api.sendGymEnquiry).toHaveBeenCalledTimes(1);
    expect(api.sendGymEnquiry).toHaveBeenCalledWith('canal-street-gym', {
      fullName: 'Asha Rao',
      email: 'asha@example.com',
      message: 'Evening classes?',
      robotToken: 'tok-1',
    });
    expect(screen.getByText('Canal Street Gym will be in touch.')).toBeTruthy();
  });
});

describe('the page', () => {
  it('shows the gym, its facilities and hours, and never asks anyone to sign in', async () => {
    draw();
    await screen.findByRole('heading', { name: 'Canal Street Gym' });
    expect(screen.getByText('Leeds')).toBeTruthy();
    expect(screen.getByText('Open 24 hours')).toBeTruthy();
    expect(screen.getByText('Friendly gym by the canal.')).toBeTruthy();
    for (const line of ['Free weights', 'Showers', 'Boxing ring']) expect(screen.getByText(line)).toBeTruthy();
    expect(screen.queryByText(/sign in/i)).toBeNull();
    await waitFor(() => expect(turnstile.render).toHaveBeenCalled());
    expect(turnstile.render.mock.calls[0][1]).toMatchObject({ sitekey: 'site-key' });
  });

  it('a page that is off or gone says so, and shows no form', async () => {
    api.getPublicGymPage.mockRejectedValue(Object.assign(new Error('404'), { response: { status: 404, data: { message: "This page isn't available." } } }));
    draw('/gyms/quiet-gym');
    await screen.findByText("This page isn't available.");
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
  });

  it("inside a gym's own website it is the form alone", async () => {
    draw('/gyms/canal-street-gym?embed=1');
    await screen.findByRole('heading', { name: 'Get in touch with Canal Street Gym' });
    expect(screen.queryByText('Friendly gym by the canal.')).toBeNull();
    expect(screen.queryByText('Boxing ring')).toBeNull();
    expect(screen.getByRole('button', { name: 'Send' })).toBeTruthy();
  });
});

describe('the form', () => {
  it('asks for what is missing before anything is sent', async () => {
    draw();
    await screen.findByRole('heading', { name: 'Canal Street Gym' });
    await waitFor(() => expect(rendered).not.toBeNull());
    pass();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Add your name.');
    type('Name', 'Asha Rao');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Add your email address or phone number, so they can reach you.');
    expect(api.sendGymEnquiry).not.toHaveBeenCalled();
  });

  it('waits for the robot check, and after a refused send asks Cloudflare for a new one', async () => {
    api.sendGymEnquiry.mockRejectedValueOnce(
      Object.assign(new Error('400'), { response: { status: 400, data: { message: 'Check your email address.' } } }),
    );
    draw();
    await screen.findByRole('heading', { name: 'Canal Street Gym' });
    await waitFor(() => expect(rendered).not.toBeNull());
    type('Name', 'Asha Rao');
    type('Email', 'asha@example');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Tick the box to show you’re not a robot.');
    expect(api.sendGymEnquiry).not.toHaveBeenCalled();
    pass('tok-1');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Check your email address.'));
    expect(turnstile.reset).toHaveBeenCalledWith('widget-1');
    // The spent token is not sent again.
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Tick the box to show you’re not a robot.'));
    expect(api.sendGymEnquiry).toHaveBeenCalledTimes(1);
  });

  it('the hidden field is out of sight, out of the tab order, and named nothing autofill knows', async () => {
    const { container } = draw();
    await screen.findByRole('heading', { name: 'Canal Street Gym' });
    const trap = container.querySelector('input[name="enq_hp"]');
    expect(trap.tabIndex).toBe(-1);
    expect(trap.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(container.querySelector('label[for="enq-hp"]').textContent).toBe('Leave this field empty');
    expect(container.querySelector('input[name="fax"]')).toBeNull();
  });

  it('when the robot check cannot load, says what to do instead of "try again"', async () => {
    delete window.turnstile;
    const append = vi.spyOn(document.head, 'appendChild').mockImplementation((el) => {
      // A blocker stops Cloudflare's script: it never loads.
      setTimeout(() => el.onerror?.(), 0);
      return el;
    });
    draw();
    await screen.findByRole('heading', { name: 'Canal Street Gym' });
    type('Name', 'Asha Rao');
    type('Email', 'asha@example.com');
    await waitFor(() => expect(append).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 10));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      "The robot check didn't load. Turn off any ad blocker for this page and reload it, or contact Canal Street Gym directly.",
    );
    expect(api.sendGymEnquiry).not.toHaveBeenCalled();
    append.mockRestore();
  });

  it('a busy page says so in its own words; a busy address says "from here"', async () => {
    const refused = (error, message) => Object.assign(new Error('429'), { response: { status: 429, data: { error, message } } });
    api.sendGymEnquiry
      .mockRejectedValueOnce(refused('page_busy', 'This page is getting a lot of messages. Please try again in an hour, or contact them directly.'))
      .mockRejectedValueOnce(refused('rate_limited', 'Too many requests'));
    draw();
    await screen.findByRole('heading', { name: 'Canal Street Gym' });
    await waitFor(() => expect(rendered).not.toBeNull());
    type('Name', 'Asha Rao');
    type('Email', 'asha@example.com');
    pass('tok-1');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe('This page is getting a lot of messages. Please try again in an hour, or contact them directly.'),
    );
    pass('tok-2');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Too many messages have been sent from here. Please try again later.'));
  });
});

describe('memberships and Join (Q1)', () => {
  const GOLD = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const TRIAL = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  const withLines = {
    ...PAGE,
    memberships: [
      {
        typeId: GOLD,
        name: 'Gold Monthly',
        description: 'Our most popular plan.',
        ask: 'join',
        free: false,
        price: '£45.00 every month',
        amount: '£45.00',
        per: 'every month',
        details: ['Unlimited classes', '£20.00 joining fee'],
      },
      { typeId: TRIAL, name: '7-day trial', description: null, ask: 'trial', free: true, price: 'Free', amount: 'Free', per: '', details: ['Lasts 7 days'] },
    ],
  };
  const line = (name) => screen.getAllByTestId('page-membership').find((li) => within(li).queryByRole('heading', { name }) !== null);

  it('THE WORST THING: Join sends only an ask for that line, to this page, and says the person still has to visit; nobody is told they joined', async () => {
    api.getPublicGymPage.mockResolvedValue({ data: { page: withLines } });
    draw();
    await screen.findByRole('heading', { name: 'Memberships' });
    await waitFor(() => expect(turnstile.render).toHaveBeenCalledTimes(1));
    fireEvent.click(within(line('Gold Monthly')).getByRole('button', { name: 'Join' }));
    // The box opens under the line pressed, and the other line keeps its own button.
    const box = within(line('Gold Monthly')).getByTestId('join-box');
    expect(box.textContent).toContain('Send your details, then pay when you visit Canal Street Gym.');
    expect(within(line('7-day trial')).getByRole('button', { name: 'Book a free trial' })).toBeTruthy();
    expect(within(box).queryByLabelText('Message (optional)')).toBeNull();
    expect(within(box).queryByLabelText('How did you hear about us?')).toBeNull();
    fireEvent.change(within(box).getByLabelText('Name'), { target: { value: 'Maya Patel' } });
    fireEvent.change(within(box).getByLabelText('Phone (optional)'), { target: { value: '07700 900123' } });
    await waitFor(() => expect(turnstile.render).toHaveBeenCalledTimes(2));
    pass('tok-join');
    fireEvent.click(within(box).getByRole('button', { name: 'Join' }));
    expect((await within(box).findByRole('alert')).textContent).toBe('Add your email address.');
    expect(api.sendGymEnquiry).not.toHaveBeenCalled();
    fireEvent.change(within(box).getByLabelText('Email *'), { target: { value: 'maya@example.com' } });
    fireEvent.click(within(box).getByRole('button', { name: 'Join' }));
    const done = await within(line('Gold Monthly')).findByText('Done. Visit Canal Street Gym to pay and start.');
    // Said where the box was, and taken to: a long form no longer leaves the person below it.
    await waitFor(() => expect(document.activeElement).toBe(done));
    // Sent, the box keeps only what happened: no form, no Cancel, no "Send your details".
    const sentBox = within(line('Gold Monthly')).getByTestId('join-box');
    expect(sentBox.textContent).toBe('Done. Visit Canal Street Gym to pay and start.');
    expect(api.sendGymEnquiry).toHaveBeenCalledTimes(1);
    expect(api.sendGymEnquiry).toHaveBeenCalledWith('canal-street-gym', {
      fullName: 'Maya Patel',
      email: 'maya@example.com',
      phone: '07700 900123',
      robotToken: 'tok-join',
      ask: { kind: 'join', typeId: GOLD },
    });
    expect(screen.queryByText(/you.re a member|welcome to|you have joined/i)).toBeNull();
  });

  it('shows each line with its price and what it gives; a free trial says they will be in touch, and Cancel closes the box', async () => {
    api.getPublicGymPage.mockResolvedValue({ data: { page: withLines } });
    draw();
    await screen.findByRole('heading', { name: 'Memberships' });
    // The price as its amount, large, and what it is for beside it (Q3).
    for (const text of ['£45.00', 'every month', 'Unlimited classes', '£20.00 joining fee', 'Our most popular plan.', 'Free', 'Lasts 7 days']) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByText('£45.00').closest('p').textContent).toBe('£45.00 every month');
    expect(screen.getByText('£45.00').className).toBe('pg-amount');
    fireEvent.click(within(line('7-day trial')).getByRole('button', { name: 'Book a free trial' }));
    const box = within(line('7-day trial')).getByTestId('join-box');
    expect(box.textContent).toContain('Send your details and Canal Street Gym will be in touch to arrange it.');
    fireEvent.click(within(box).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByTestId('join-box')).toBeNull();
    expect(within(line('7-day trial')).getByRole('button', { name: 'Book a free trial' })).toBeTruthy();
  });

  // Round one's H2: a free membership never tells the person to pay, before or after they send.
  it('a free membership says the business will be in touch, never to pay', async () => {
    const COMMUNITY = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
    api.getPublicGymPage.mockResolvedValue({
      data: { page: { ...PAGE, memberships: [{ typeId: COMMUNITY, name: 'Community', description: null, ask: 'join', free: true, price: 'Free', amount: 'Free', per: '', details: [] }] } },
    });
    draw();
    await screen.findByRole('heading', { name: 'Memberships' });
    await waitFor(() => expect(turnstile.render).toHaveBeenCalledTimes(1));
    fireEvent.click(within(line('Community')).getByRole('button', { name: 'Join' }));
    const box = within(line('Community')).getByTestId('join-box');
    expect(box.textContent).toContain('Send your details and Canal Street Gym will be in touch to arrange it.');
    expect(box.textContent).not.toMatch(/pay/i);
    fireEvent.change(within(box).getByLabelText('Name'), { target: { value: 'Maya Patel' } });
    fireEvent.change(within(box).getByLabelText('Email *'), { target: { value: 'maya@example.com' } });
    await waitFor(() => expect(turnstile.render).toHaveBeenCalledTimes(2));
    pass('tok-free');
    fireEvent.click(within(box).getByRole('button', { name: 'Join' }));
    await within(line('Community')).findByText('Done. Canal Street Gym will be in touch to get you started.');
    expect(within(line('Community')).getByTestId('join-box').textContent).not.toMatch(/pay/i);
  });

  it('a paid trial is never called free', async () => {
    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...PAGE, memberships: [{ ...withLines.memberships[1], free: false, price: '£10.00', amount: '£10.00' }] } } });
    draw();
    await screen.findByRole('heading', { name: 'Memberships' });
    expect(screen.getByRole('button', { name: 'Book a trial' })).toBeTruthy();
    expect(screen.getByTestId('page-membership').textContent).not.toMatch(/free/i);
  });

  it("no lines shown, no Memberships section; inside a gym's own website, the form alone", async () => {
    draw();
    await screen.findByRole('heading', { name: 'Canal Street Gym' });
    expect(screen.queryByRole('heading', { name: 'Memberships' })).toBeNull();
    cleanup();
    api.getPublicGymPage.mockResolvedValue({ data: { page: withLines } });
    draw('/gyms/canal-street-gym?embed=1');
    await screen.findByRole('heading', { name: 'Get in touch with Canal Street Gym' });
    expect(screen.queryByRole('button', { name: 'Join' })).toBeNull();
  });
});

describe('the look and colour the business picked (Q3)', () => {
  const root = () => document.querySelector('.pg');

  it('draws the page in its look, with the colour in the shade that look uses, and the robot check to match', async () => {
    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...PAGE, look: 'bold', colour: 'blue' } } });
    draw();
    await screen.findByRole('heading', { level: 1, name: 'Canal Street Gym' });
    expect(root().firstElementChild.className).toContain('pg-bold');
    expect(root().style.getPropertyValue('--pg-fill')).toBe(PAGE_COLOURS.blue.dark.fill);
    expect(root().style.getPropertyValue('--pg-bg')).toBe(PAGE_LOOKS.bold.bg);
    await waitFor(() => expect(turnstile.render).toHaveBeenCalled());
    expect(turnstile.render.mock.calls[0][1]).toMatchObject({ theme: 'dark' });
    cleanup();

    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...PAGE, look: 'calm', colour: 'teal' } } });
    draw();
    await screen.findByRole('heading', { level: 1, name: 'Canal Street Gym' });
    expect(root().firstElementChild.className).toContain('pg-calm');
    expect(root().style.getPropertyValue('--pg-fill')).toBe(PAGE_COLOURS.teal.light.fill);
    await waitFor(() => expect(turnstile.render).toHaveBeenCalledTimes(2));
    expect(turnstile.render.mock.calls[1][1]).toMatchObject({ theme: 'light' });
  });

  it('a page saved before looks existed is drawn as it always was: Clean, orange', async () => {
    draw();
    await screen.findByRole('heading', { level: 1, name: 'Canal Street Gym' });
    expect(root().firstElementChild.className).toContain('pg-clean');
    expect(root().style.getPropertyValue('--pg-fill')).toBe(PAGE_COLOURS.orange.light.fill);
  });

  it("the form inside a business's own website is in the page's look too", async () => {
    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...PAGE, look: 'photo', colour: 'green' } } });
    draw('/gyms/canal-street-gym?embed=1');
    await screen.findByRole('heading', { name: 'Get in touch with Canal Street Gym' });
    expect(root().firstElementChild.className).toContain('pg-photo');
    expect(root().style.getPropertyValue('--pg-fill')).toBe(PAGE_COLOURS.green.light.fill);
  });

  it('the menu bar names only the parts the page has, and its button goes to the memberships, or to the form when there are none', async () => {
    api.getPublicGymPage.mockResolvedValue({
      data: { page: { ...PAGE, memberships: [{ typeId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', name: 'Gold', description: null, ask: 'join', free: false, price: '£45.00 every month', amount: '£45.00', per: 'every month', details: [] }] } },
    });
    draw();
    const menu = await screen.findByRole('navigation', { name: 'Canal Street Gym menu' });
    const links = within(menu).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')]);
    expect(links).toEqual([
      ['Canal Street Gym', '#pg-top'],
      ['About us', '#pg-about'],
      ['Memberships', '#pg-memberships'],
      ['Facilities', '#pg-facilities'],
      ['Get in touch', '#pg-contact'],
      ['Join', '#pg-memberships'],
    ]);
    // Every place a link goes to is on the page.
    for (const [, href] of links) expect(document.getElementById(href.slice(1)), href).not.toBeNull();
    cleanup();

    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...PAGE, about: '', facilities: [], ownFacilities: [] } } });
    draw();
    const bare = await screen.findByRole('navigation', { name: 'Canal Street Gym menu' });
    expect(within(bare).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Canal Street Gym', '#pg-top'],
      ['Get in touch', '#pg-contact'],
    ]);
  });

  it("the foot of the page says the business's name, its town and today's hours", async () => {
    draw();
    await screen.findByRole('heading', { level: 1, name: 'Canal Street Gym' });
    const foot = screen.getByRole('contentinfo');
    expect(foot.textContent).toContain('Canal Street Gym');
    expect(within(foot).getByText('Leeds · Open 24 hours')).toBeTruthy();
    expect(within(foot).getByRole('link', { name: 'Back to top' }).getAttribute('href')).toBe('#pg-top');
  });
});

describe('photos (20c-iv-b)', () => {
  const ids = ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'];
  const withPhotos = (list) => ({ ...PAGE, photos: list.map((id) => ({ id, width: 2000, height: 1500 })) });

  it("the main photo is the large one, each from this page's own address, and a tap opens it full size", async () => {
    api.getPublicGymPage.mockResolvedValue({ data: { page: withPhotos(ids) } });
    draw();
    const main = await screen.findByRole('img', { name: 'Canal Street Gym, photo 1 of 3' });
    expect(main.getAttribute('src')).toMatch(new RegExp(`/v1/public/gyms/canal-street-gym/photos/${ids[0]}$`));
    expect(screen.getByRole('img', { name: 'Canal Street Gym, photo 3 of 3' }).getAttribute('src')).toMatch(new RegExp(`/photos/${ids[2]}$`));

    fireEvent.click(screen.getByRole('img', { name: 'Canal Street Gym, photo 2 of 3' }).closest('button'));
    const viewer = screen.getByRole('dialog', { name: 'Canal Street Gym, photo 2 of 3' });
    expect(viewer.textContent).toContain('2 of 3');
    fireEvent.click(screen.getByRole('button', { name: 'Next photo' }));
    expect(screen.getByRole('dialog', { name: 'Canal Street Gym, photo 3 of 3' })).toBeTruthy();
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByRole('dialog', { name: 'Canal Street Gym, photo 1 of 3' })).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('each photo is trimmed to fit its box, and a tap shows the whole photo (Kd, 2026-12-09)', async () => {
    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...PAGE, photos: [{ id: ids[0], width: 1500, height: 2000 }, { id: ids[1], width: 2000, height: 1500 }] } } });
    draw();
    const main = await screen.findByRole('img', { name: 'Canal Street Gym, photo 1 of 2' });
    // The main photo at the top, the rest under Photos: each in a box of the look's shape (gymPage.css trims it to fit).
    expect(main.closest('button').className).toBe('pg-photo-main');
    expect(main.closest('header')).not.toBeNull();
    const second = screen.getByRole('img', { name: 'Canal Street Gym, photo 2 of 2' });
    expect(within(screen.getByRole('region', { name: 'Photos' })).getByRole('img')).toBe(second);
    fireEvent.click(second.closest('button'));
    const whole = within(screen.getByRole('dialog', { name: 'Canal Street Gym, photo 2 of 2' })).getByRole('img');
    expect(whole.className).toContain('object-contain');
    expect(whole.className).not.toContain('object-cover');
  });

  it('one photo has no Previous or Next; no photos, no photo section', async () => {
    api.getPublicGymPage.mockResolvedValue({ data: { page: withPhotos(ids.slice(0, 1)) } });
    draw();
    fireEvent.click((await screen.findByRole('img', { name: 'Canal Street Gym, photo 1 of 1' })).closest('button'));
    expect(screen.queryByRole('button', { name: 'Next photo' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    cleanup();
    api.getPublicGymPage.mockResolvedValue({ data: { page: withPhotos([]) } });
    draw();
    await screen.findByRole('heading', { name: 'Canal Street Gym' });
    expect(screen.queryByRole('region', { name: 'Photos' })).toBeNull();
    expect(screen.queryAllByRole('img')).toHaveLength(0);
  });

  it("the logo is in the menu bar above the name, whole, from this page's own address; with none, the name in its place (Q2, Q3)", async () => {
    const LOGO = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...PAGE, logo: { id: LOGO } } } });
    draw();
    const logo = await screen.findByRole('img', { name: 'Canal Street Gym logo' });
    expect(logo.getAttribute('src')).toContain(`/v1/public/gyms/canal-street-gym/logo/${LOGO}`);
    expect(logo.className).toContain('object-contain');
    expect(logo.closest('nav')).toBe(screen.getByRole('navigation', { name: 'Canal Street Gym menu' }));
    const name = screen.getByRole('heading', { level: 1, name: 'Canal Street Gym' });
    expect(logo.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    cleanup();

    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...PAGE, logo: null } } });
    draw();
    await screen.findByRole('heading', { level: 1, name: 'Canal Street Gym' });
    expect(screen.queryByRole('img', { name: 'Canal Street Gym logo' })).toBeNull();
    expect(within(screen.getByRole('navigation', { name: 'Canal Street Gym menu' })).getByText('Canal Street Gym')).toBeTruthy();
  });

  it("inside a gym's own website the form stays alone, with no photos", async () => {
    api.getPublicGymPage.mockResolvedValue({ data: { page: withPhotos(ids) } });
    draw('/gyms/canal-street-gym?embed=1');
    await screen.findByRole('heading', { name: 'Get in touch with Canal Street Gym' });
    expect(screen.queryAllByRole('img')).toHaveLength(0);
  });
});
