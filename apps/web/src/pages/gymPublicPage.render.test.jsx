// A gym's own page and its form (ROADMAP 20c-iv-a), and where its visits came from (Q5).
//
// THE WORST THING THIS SCREEN COULD DO: send a person's message to the wrong gym, or
// tell them something about who a gym already has. So the first test: the form goes to
// the page's own address and nowhere else, and a sent form says only thanks. Since Q3, also:
// show a part the business hid, or its photos. The server sends neither; the page draws only the
// parts it is told to show, and their own photos, whatever else arrives.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const api = { getPublicGymPage: vi.fn(), sendGymEnquiry: vi.fn(), reportPage: vi.fn(), visit: vi.fn() };
// The website's own client (Q6): its page and its form stand in; its picture addresses are its own.
vi.mock('../api/publicPageApi', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    websiteApi: (base) => ({
      ...actual.websiteApi(base),
      getPage: (slug) => api.getPublicGymPage(slug),
      sendEnquiry: (slug, body) => api.sendGymEnquiry(slug, body),
      report: (slug, body) => api.reportPage(slug, body),
      visit: (slug, from) => api.visit(slug, from),
    }),
  };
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
  window.sessionStorage.clear();
  window.history.replaceState(null, '', '/');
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

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const D = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
/** Photos as the server sends them: `[id, place]` each, in its order. */
const placed = (list) => list.map(([id, place]) => ({ id, width: 2000, height: 1500, place }));
const GOLD = { typeId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', name: 'Gold Monthly', description: null, ask: 'join', free: false, price: '£45.00 every month', amount: '£45.00', per: 'every month', details: [] };

describe('the worst thing (Q3): a part the business hid, or its photos', () => {
  const photos = placed([
    [A, 'main'],
    [B, 'about'],
    [C, 'memberships'],
    [D, 'facilities'],
  ]);
  const ids = () => [...document.querySelectorAll('section[id^="pg-"]')].map((s) => s.id);
  const alts = () => screen.queryAllByRole('img').map((img) => img.getAttribute('alt'));

  it('is drawn nowhere, its words and photos present or not: not its section, not the menu, not the top’s buttons', async () => {
    // About us, Memberships and Facilities hidden, and their words and photos sent anyway.
    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...PAGE, memberships: [GOLD], photos, parts: ['hours'] } } });
    draw();
    const menu = await screen.findByRole('navigation', { name: 'Canal Street Gym menu' });
    expect(within(menu).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Canal Street Gym', '#pg-top'],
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
    // Only the big photo at the top, which belongs to no part.
    expect(alts()).toEqual(['Canal Street Gym']);
    // The form is still there: a visitor can always get in touch.
    expect(ids()).toContain('pg-contact');
  });

  it('nothing hidden: every part, in the order the business gave, each with its own photos', async () => {
    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...PAGE, memberships: [GOLD], photos, parts: ['facilities', 'memberships', 'about', 'hours'] } } });
    draw();
    await screen.findByRole('navigation', { name: 'Canal Street Gym menu' });
    expect(ids().filter((id) => id !== 'pg-top' && id !== 'pg-contact')).toEqual(['pg-facilities', 'pg-memberships', 'pg-about']);
    const inPart = (id) => within(document.getElementById(id)).getAllByRole('img').map((img) => img.getAttribute('alt'));
    expect(inPart('pg-about')).toEqual(['Canal Street Gym, About us photo 1 of 1']);
    expect(inPart('pg-memberships')).toEqual(['Canal Street Gym, Memberships photo 1 of 1']);
    expect(inPart('pg-facilities')).toEqual(['Canal Street Gym, Facilities photo 1 of 1']);
  });

  it('no photo is cut or boxed (Kd, 2026-12-10: "it should adjust to pic ... not leave boxes like that"): each is the only picture in its frame', async () => {
    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...PAGE, memberships: [GOLD], photos, parts: ['about', 'memberships', 'facilities', 'hours'] } } });
    draw();
    await screen.findByRole('navigation', { name: 'Canal Street Gym menu' });
    const named = screen.getAllByRole('img').filter((img) => img.closest('.pg-photo-main, .pg-frames'));
    expect(named).toHaveLength(4);
    for (const img of named) {
      expect(img.alt, 'a photo visitors are told about').not.toBe('');
      expect([...img.closest('button').querySelectorAll('img')], img.alt).toEqual([img]);
    }
    // That the page's styles give each photo its own shape is gymPageLooks.test.js's and websiteFrames.test.js's (this file cannot read a file).
  });

  // Round one's test gap: the full-size view, opened and stepped through to its end, holds only the photos drawn.
  it.each([
    ['hidden parts', ['hours'], ['Canal Street Gym']],
    ['the business’s order', ['facilities', 'about', 'memberships', 'hours'], ['Canal Street Gym', 'Canal Street Gym, Facilities photo 1 of 1', 'Canal Street Gym, About us photo 1 of 1', 'Canal Street Gym, Memberships photo 1 of 1']],
  ])('the full-size view steps only through the photos drawn, in the order they are drawn: %s', async (_, parts, seen) => {
    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...PAGE, memberships: [GOLD], photos, parts } } });
    draw();
    fireEvent.click(await screen.findByRole('button', { name: 'Open Canal Street Gym full size' }));
    const shown = [];
    for (let i = 0; i < 6; i += 1) {
      shown.push(screen.getByRole('dialog').getAttribute('aria-label'));
      const next = screen.queryByRole('button', { name: 'Next photo' });
      if (next === null) break;
      fireEvent.click(next);
    }
    // Next goes round: the first photo again after the last.
    expect(shown.slice(0, seen.length)).toEqual(seen);
    expect(new Set(shown)).toEqual(new Set(seen));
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

// The page counts its visit and tidies its address just after it is drawn, so each is waited for: on a slow machine the
// heading is found first.
describe('where the visit came from (Q5): the word the card or the link put in the address', () => {
  const sendMessage = async () => {
    type('Name', 'Asha Rao');
    type('Email', 'asha@example.com');
    await waitFor(() => expect(rendered).not.toBeNull());
    pass('tok-1');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await screen.findByText('Thanks, Asha.');
  };

  it('counts the visit once the page is on the screen, from the printed card, and takes the word off the address bar', async () => {
    window.history.replaceState(null, '', '/gyms/canal-street-gym?from=print&utm=x#contact');
    let loaded;
    api.getPublicGymPage.mockReturnValue(new Promise((resolve) => (loaded = resolve)));
    draw();
    await waitFor(() => expect(api.getPublicGymPage).toHaveBeenCalled());
    expect(api.visit).not.toHaveBeenCalled();
    await act(async () => loaded({ data: { page: PAGE } }));
    await screen.findByRole('heading', { name: 'Canal Street Gym' });
    await waitFor(() => expect(`${window.location.pathname}${window.location.search}${window.location.hash}`).toBe('/gyms/canal-street-gym?utm=x#contact'));
    await waitFor(() => expect(api.visit).toHaveBeenCalledTimes(1));
    expect(api.visit).toHaveBeenCalledWith('canal-street-gym', 'print');
    await sendMessage();
    expect(api.sendGymEnquiry.mock.calls[0][1].from).toBe('print');
  });

  it('opened again in the same tab: not counted again, and a Join sent then still says the printed card', async () => {
    window.history.replaceState(null, '', '/gyms/canal-street-gym?from=print');
    draw();
    await screen.findByRole('heading', { name: 'Canal Street Gym' });
    await waitFor(() => expect(api.visit).toHaveBeenCalledTimes(1));
    cleanup();
    draw();
    await screen.findByRole('heading', { name: 'Canal Street Gym' });
    await sendMessage();
    expect(api.visit).toHaveBeenCalledTimes(1);
    expect(api.sendGymEnquiry.mock.calls[0][1].from).toBe('print');
  });

  it('opened from Your website’s Open, the business’s own look: never counted, not even when the tab is opened again, and a Join sent from it says so', async () => {
    window.history.replaceState(null, '', '/gyms/canal-street-gym?from=yours');
    draw();
    await screen.findByRole('heading', { name: 'Canal Street Gym' });
    await waitFor(() => expect(`${window.location.pathname}${window.location.search}`).toBe('/gyms/canal-street-gym'));
    cleanup();
    draw();
    await screen.findByRole('heading', { name: 'Canal Street Gym' });
    await sendMessage();
    expect(api.visit).not.toHaveBeenCalled();
    // The server counts nothing sent with this word (websiteVisits.routes.test.ts).
    expect(api.sendGymEnquiry.mock.calls[0][1].from).toBe('yours');
  });

  it('with no word, the visit is sent without one and the form sends none', async () => {
    window.history.replaceState(null, '', '/gyms/canal-street-gym');
    draw();
    await screen.findByRole('heading', { name: 'Canal Street Gym' });
    await waitFor(() => expect(api.visit).toHaveBeenCalledWith('canal-street-gym', null));
    await sendMessage();
    expect(Object.hasOwn(api.sendGymEnquiry.mock.calls[0][1], 'from')).toBe(false);
  });

  it('the form alone, inside the business’s own website, is no visit', async () => {
    window.history.replaceState(null, '', '/gyms/canal-street-gym?embed=1&from=post');
    draw('/gyms/canal-street-gym?embed=1');
    await screen.findByRole('heading', { name: 'Get in touch with Canal Street Gym' });
    expect(api.visit).not.toHaveBeenCalled();
  });

  it('a page that does not open is no visit', async () => {
    window.history.replaceState(null, '', '/gyms/canal-street-gym?from=print');
    api.getPublicGymPage.mockRejectedValue({ response: { status: 404, data: { error: 'page_not_found' } } });
    draw();
    await waitFor(() => expect(api.getPublicGymPage).toHaveBeenCalled());
    await screen.findByText(/./, { selector: '.pg-text' });
    expect(api.visit).not.toHaveBeenCalled();
  });
});

describe('the worst thing (Q9-a): a detail the business did not tick, or a link that sends visitors elsewhere', () => {
  const NO_LINKS = { instagram: null, facebook: null, tiktok: null, youtube: null, website: null };
  const NO_REACH = { address: null, phone: null, whatsapp: null, email: null };

  it('draws only the details the server sends, each one press away, and nothing at all when none is sent', async () => {
    draw();
    await screen.findByRole('heading', { name: 'Canal Street Gym' });
    // A page from before Q9-a, and one with nothing ticked: no list of ways to reach the business.
    expect(screen.queryByRole('list', { name: 'How to reach Canal Street Gym' })).toBeNull();
    expect(screen.queryByRole('list', { name: 'Canal Street Gym online' })).toBeNull();
    cleanup();
    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...PAGE, reach: { ...NO_REACH, phone: '0113 496 0000', whatsapp: '441134960000' }, links: NO_LINKS } } });
    draw();
    const list = await screen.findByRole('list', { name: 'How to reach Canal Street Gym' });
    expect(within(list).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['tel:01134960000', 'https://wa.me/441134960000']);
    expect(within(list).getByRole('link', { name: 'Chat on WhatsApp' }).getAttribute('target')).toBe('_blank');
    expect(screen.queryByRole('link', { name: /^Get directions/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /^Email/ })).toBeNull();
  });

  it('the address opens directions, the email a new message, and the links open in a new tab that cannot reach back to the page', async () => {
    api.getPublicGymPage.mockResolvedValue({
      data: {
        page: {
          ...PAGE,
          reach: { address: '1 Canal St, Leeds LS1 4AB', phone: null, whatsapp: null, email: 'desk@canalstreet.co.uk' },
          links: { ...NO_LINKS, instagram: 'https://www.instagram.com/canalstreetgym/', website: 'https://canalstreet.co.uk/' },
        },
      },
    });
    draw();
    const list = await screen.findByRole('list', { name: 'How to reach Canal Street Gym' });
    expect(within(list).getByRole('link', { name: 'Get directions to 1 Canal St, Leeds LS1 4AB' }).getAttribute('href')).toBe(
      'https://www.google.com/maps/search/?api=1&query=1%20Canal%20St%2C%20Leeds%20LS1%204AB',
    );
    expect(within(list).getByRole('link', { name: 'Email desk@canalstreet.co.uk' }).getAttribute('href')).toBe('mailto:desk@canalstreet.co.uk');
    // The links twice: as buttons in Get in touch, and at the foot.
    const online = screen.getAllByRole('list', { name: 'Canal Street Gym online' });
    expect(online).toHaveLength(2);
    for (const each of online) {
      const links = within(each).getAllByRole('link');
      expect(links.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
        ['Instagram', 'https://www.instagram.com/canalstreetgym/'],
        ['Website', 'https://canalstreet.co.uk/'],
      ]);
      for (const a of links) {
        expect(a.getAttribute('target')).toBe('_blank');
        expect(a.getAttribute('rel')).toBe('noopener noreferrer nofollow');
      }
      // Each beside its own service's mark (Kd, at Q11's click-through), which a screen reader skips: the name says it.
      expect(links.map((a) => a.querySelector('svg')?.dataset.mark ?? a.querySelector('svg')?.getAttribute('class'))).toEqual(['instagram', expect.stringContaining('lucide-globe')]);
      expect(links.every((a) => a.querySelector('svg').getAttribute('aria-hidden') === 'true')).toBe(true);
      expect(within(each).getByRole('link', { name: 'Instagram' })).toBeTruthy();
    }
  });

  it('every service the website links to has its own mark, never another’s', async () => {
    api.getPublicGymPage.mockResolvedValue({
      data: {
        page: {
          ...PAGE,
          links: {
            instagram: 'https://www.instagram.com/canalstreetgym/',
            facebook: 'https://www.facebook.com/canalstreetgym',
            tiktok: 'https://www.tiktok.com/@canalstreetgym',
            youtube: 'https://www.youtube.com/@canalstreetgym',
            website: 'https://canalstreet.co.uk/',
          },
        },
      },
    });
    draw();
    const [buttons] = await screen.findAllByRole('list', { name: 'Canal Street Gym online' });
    expect(within(buttons).getAllByRole('link').map((a) => [a.textContent, a.querySelector('svg')?.dataset.mark ?? 'globe'])).toEqual([
      ['Instagram', 'instagram'],
      ['Facebook', 'facebook'],
      ['TikTok', 'tiktok'],
      ['YouTube', 'youtube'],
      ['Website', 'globe'],
    ]);
  });

  it('a link the rule would not keep is never drawn, whatever arrives', async () => {
    api.getPublicGymPage.mockResolvedValue({
      data: {
        page: {
          ...PAGE,
          reach: NO_REACH,
          links: {
            instagram: 'https://instagram.com.free-gift.io/canalstreetgym/',
            facebook: 'https://l.facebook.com/l.php?u=https%3A%2F%2Fevil.example',
            tiktok: 'javascript:alert(1)',
            youtube: 'https://www.youtube.com/redirect?q=https://evil.example',
            website: 'https://canalstreet.co.uk/',
          },
        },
      },
    });
    draw();
    await screen.findByRole('heading', { name: 'Canal Street Gym' });
    const hrefs = [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href'));
    expect(hrefs.filter((href) => /free-gift|l\.php|javascript:|redirect/.test(href))).toEqual([]);
    expect(hrefs.filter((href) => href === 'https://canalstreet.co.uk/')).toHaveLength(2);
  });
});

describe('the page', () => {
  it('shows the gym, its facilities and hours, and never asks anyone to sign in', async () => {
    draw();
    await screen.findByRole('heading', { name: 'Canal Street Gym' });
    const top = document.getElementById('pg-top');
    expect(within(top).getByText('Leeds')).toBeTruthy();
    expect(within(top).getByText('Open 24 hours')).toBeTruthy();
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

  // Kd, 2026-12-11, at Q10's click-through: "not looking good not professional footer". The foot is a business website's:
  // the business, its quick links, how to reach it and where it is online, each only where it has something, and the
  // copyright and Back to top along the bottom.
  it("the foot of the page says the business's name, its town and today's hours, its parts, and Back to top", async () => {
    draw();
    await screen.findByRole('heading', { level: 1, name: 'Canal Street Gym' });
    const foot = screen.getByRole('contentinfo');
    expect(within(foot).getByText('Canal Street Gym')).toBeTruthy();
    expect(within(foot).getByText('Leeds')).toBeTruthy();
    expect(within(foot).getByText('Open 24 hours')).toBeTruthy();
    expect(within(foot).getByText(`© ${new Date().getFullYear()} Canal Street Gym`)).toBeTruthy();
    expect(within(foot).getByRole('link', { name: 'Back to top' }).getAttribute('href')).toBe('#pg-top');
    // Nothing ticked to show and no links: no Contact and no Find us online.
    expect(within(foot).queryByText('Contact')).toBeNull();
    expect(within(foot).queryByText('Find us online')).toBeNull();
    const quick = within(foot).getByRole('navigation', { name: 'Canal Street Gym quick links' });
    expect(within(quick).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['About us', '#pg-about'],
      ['Facilities', '#pg-facilities'],
      // Opening hours of 24 hours with no week are said at the top, not drawn as a part: not listed.
      ['Get in touch', '#pg-contact'],
    ]);
  });

  // Kd, 2026-12-11, at Q10's click-through: "get in touch box seems long out of context shape". Get in touch is as wide as
  // every other part, its details beside its form on a wide page; the week's hours are a part of their own above it.
  it('Get in touch is a part of its own, under Opening hours, says what to do, and an email address breaks only after its @', async () => {
    api.getPublicGymPage.mockResolvedValue({
      data: {
        page: {
          ...PAGE,
          parts: ['about', 'hours'],
          hours: { ...PAGE.hours, mode: 'scheduled' },
          reach: { address: null, phone: null, whatsapp: null, email: 'desk@canalstreet.co.uk' },
        },
      },
    });
    draw();
    await screen.findByRole('heading', { name: 'Get in touch' });
    const contact = document.getElementById('pg-contact');
    const week = document.getElementById('pg-hours');
    expect(week).not.toBeNull();
    expect(contact.parentElement.tagName).toBe('MAIN');
    expect(week.parentElement).toBe(contact.parentElement);
    expect(week.nextElementSibling).toBe(contact);
    expect(within(contact).getByText('Have a question? Send a message and Canal Street Gym will get back to you.')).toBeTruthy();
    const email = within(contact).getByLabelText('Email desk@canalstreet.co.uk');
    expect(email.textContent).toContain('desk@canalstreet.co.uk');
    const words = email.querySelector('.pg-reach-text');
    expect(words.firstChild.textContent).toBe('desk@');
    expect(words.querySelector('wbr')).not.toBeNull();
    // Kd: 'now it is way too much big'. The four short fields two to a row where there is room, a shorter message box, and
    // the robot check's box only for those who must tap it, as at sign-in.
    const row = within(contact).getByLabelText('Name').closest('.grid');
    expect(['Email', 'Phone', 'How did you hear about us?'].map((name) => row.contains(within(contact).getByLabelText(name)))).toEqual([true, true, true]);
    expect(within(contact).getByLabelText('Message (optional)').getAttribute('rows')).toBe('3');
    await waitFor(() => expect(turnstile.render).toHaveBeenCalled());
    expect(turnstile.render.mock.calls[0][1]).toMatchObject({ appearance: 'interaction-only' });
  });

  it('the foot names only the parts the page draws, a section of its own by its title, and the same details as Get in touch', async () => {
    const KIDS = '11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const HIDDEN = '22222222-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const NO_LINKS = { instagram: null, facebook: null, tiktok: null, youtube: null, website: null };
    api.getPublicGymPage.mockResolvedValue({
      data: {
        page: {
          ...PAGE,
          parts: ['about', KIDS, 'hours'],
          sections: [
            { id: KIDS, title: 'Kids classes', words: 'Saturdays.' },
            { id: HIDDEN, title: 'Hidden one', words: 'Not for visitors.' },
          ],
          reach: { address: '1 Canal St, Leeds LS1 4AB', phone: null, whatsapp: null, email: 'desk@canalstreet.co.uk' },
          links: { ...NO_LINKS, instagram: 'https://www.instagram.com/canalstreetgym/' },
        },
      },
    });
    draw();
    const foot = await screen.findByRole('contentinfo');
    await within(foot).findByText('Kids classes');
    const quick = within(foot).getByRole('navigation', { name: 'Canal Street Gym quick links' });
    expect(within(quick).getAllByRole('link').map((a) => a.textContent)).toEqual(['About us', 'Kids classes', 'Get in touch']);
    expect(foot.textContent).not.toContain('Hidden one');
    expect(foot.textContent).not.toContain('Facilities');
    const reach = (name) => within(screen.getByRole('list', { name })).getAllByRole('link').map((a) => [a.getAttribute('aria-label'), a.getAttribute('href')]);
    expect(reach('Contact Canal Street Gym')).toEqual(reach('How to reach Canal Street Gym'));
    expect(reach('Contact Canal Street Gym')).toEqual([
      ['Get directions to 1 Canal St, Leeds LS1 4AB', 'https://www.google.com/maps/search/?api=1&query=1%20Canal%20St%2C%20Leeds%20LS1%204AB'],
      ['Email desk@canalstreet.co.uk', 'mailto:desk@canalstreet.co.uk'],
    ]);
    expect(within(foot).getByText('Find us online')).toBeTruthy();
  });
});

describe('photos, each in its own part (20c-iv-b; Q3)', () => {
  const withPhotos = (list) => ({ ...PAGE, photos: placed(list) });

  it('a photo with a small copy is drawn from it on a small screen, the photo beside it for a wide one, and opens whole (Q6)', async () => {
    api.getPublicGymPage.mockResolvedValue({
      data: {
        page: {
          ...PAGE,
          photos: [
            { id: A, width: 2000, height: 1500, place: 'main', small: { width: 1200, height: 900 } },
            { id: B, width: 2000, height: 1500, place: 'facilities', small: null },
          ],
          logo: { id: D, small: true },
        },
      },
    });
    draw();
    const main = await screen.findByRole('img', { name: 'Canal Street Gym' });
    expect(main.getAttribute('src')).toMatch(new RegExp(`/photos/${A}/small$`));
    expect(main.getAttribute('srcset')).toMatch(new RegExp(`/photos/${A}/small 1200w, .*/photos/${A} 2000w$`));
    expect(main.getAttribute('sizes')).not.toBeNull();
    // A photo added before Q6 has none: the photo itself, nothing else.
    const plain = within(document.getElementById('pg-facilities')).getByRole('img');
    expect(plain.getAttribute('src')).toMatch(new RegExp(`/photos/${B}$`));
    expect(plain.getAttribute('srcset')).toBeNull();
    // The logo is drawn small, from its small copy.
    expect(screen.getByRole('img', { name: 'Canal Street Gym logo' }).getAttribute('src')).toMatch(new RegExp(`/logo/${D}/small$`));
    // Opened full size: the photo itself, never its small copy.
    fireEvent.click(main.closest('button'));
    const whole = within(screen.getByRole('dialog', { name: 'Canal Street Gym' })).getByRole('img');
    expect(whole.getAttribute('src')).toMatch(new RegExp(`/photos/${A}$`));
  });

  it("the big photo is at the top and each part's own sit in that part, each from this page's own address; a tap opens it full size", async () => {
    api.getPublicGymPage.mockResolvedValue({
      data: {
        page: withPhotos([
          [A, 'main'],
          [B, 'about'],
          [C, 'facilities'],
          [D, 'facilities'],
        ]),
      },
    });
    draw();
    const main = await screen.findByRole('img', { name: 'Canal Street Gym' });
    expect(main.getAttribute('src')).toMatch(new RegExp(`/v1/public/gyms/canal-street-gym/photos/${A}$`));
    // Its frame is the photo itself (gymPage.css): one picture in it, nothing drawn around it.
    expect(main.closest('button').className).toBe('pg-photo-main');
    expect(main.closest('button').querySelectorAll('img')).toHaveLength(1);
    expect(main.closest('header')).not.toBeNull();
    expect(within(document.getElementById('pg-about')).getByRole('img').getAttribute('alt')).toBe('Canal Street Gym, About us photo 1 of 1');
    const list = within(document.getElementById('pg-facilities')).getByRole('list', { name: 'Facilities photos' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    const facilities = within(list).getAllByRole('img');
    expect(facilities.map((img) => img.getAttribute('alt'))).toEqual(['Canal Street Gym, Facilities photo 1 of 2', 'Canal Street Gym, Facilities photo 2 of 2']);
    expect(facilities[1].getAttribute('src')).toMatch(new RegExp(`/photos/${D}$`));

    // A tap shows the whole photo, and Next goes through every photo on the page.
    fireEvent.click(facilities[0].closest('button'));
    const whole = within(screen.getByRole('dialog', { name: 'Canal Street Gym, Facilities photo 1 of 2' })).getByRole('img');
    expect(whole.className).toContain('object-contain');
    expect(whole.className).not.toContain('object-cover');
    fireEvent.click(screen.getByRole('button', { name: 'Next photo' }));
    expect(screen.getByRole('dialog', { name: 'Canal Street Gym, Facilities photo 2 of 2' })).toBeTruthy();
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByRole('dialog', { name: 'Canal Street Gym' })).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a part with photos and no words still shows, with them; the menu names it', async () => {
    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...withPhotos([[B, 'facilities']]), about: '', facilities: [], ownFacilities: [] } } });
    draw();
    const img = await screen.findByRole('img', { name: 'Canal Street Gym, Facilities photo 1 of 1' });
    expect(img.closest('section').id).toBe('pg-facilities');
    expect(within(screen.getByRole('navigation', { name: 'Canal Street Gym menu' })).getByRole('link', { name: 'Facilities' })).toBeTruthy();
    expect(document.getElementById('pg-about')).toBeNull();
  });

  it("Memberships' own photos sit under its heading, while a membership is shown", async () => {
    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...withPhotos([[C, 'memberships']]), memberships: [GOLD] } } });
    draw();
    const img = await screen.findByRole('img', { name: 'Canal Street Gym, Memberships photo 1 of 1' });
    expect(img.closest('section').id).toBe('pg-memberships');
  });

  it('one photo has no Previous or Next; no photos, none drawn', async () => {
    api.getPublicGymPage.mockResolvedValue({ data: { page: withPhotos([[A, 'about']]) } });
    draw();
    fireEvent.click((await screen.findByRole('img', { name: 'Canal Street Gym, About us photo 1 of 1' })).closest('button'));
    expect(screen.queryByRole('button', { name: 'Next photo' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    cleanup();
    api.getPublicGymPage.mockResolvedValue({ data: { page: withPhotos([]) } });
    draw();
    await screen.findByRole('heading', { level: 1, name: 'Canal Street Gym' });
    expect(document.querySelector('.pg-frames')).toBeNull();
    expect(screen.queryAllByRole('img')).toHaveLength(0);
  });

  it('the headline is the big line, with the name over it; with none, the name is (Q3)', async () => {
    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...PAGE, headline: 'A fully equipped gym in Leeds' } } });
    draw();
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('A fully equipped gym in Leeds');
    expect(document.querySelector('.pg-kicker').textContent).toBe('Canal Street Gym');
    cleanup();
    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...PAGE, headline: '' } } });
    draw();
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('Canal Street Gym');
    expect(document.querySelector('.pg-kicker')).toBeNull();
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
    api.getPublicGymPage.mockResolvedValue({
      data: {
        page: withPhotos([
          [A, 'main'],
          [B, 'about'],
        ]),
      },
    });
    draw('/gyms/canal-street-gym?embed=1');
    await screen.findByRole('heading', { name: 'Get in touch with Canal Street Gym' });
    expect(screen.queryAllByRole('img')).toHaveLength(0);
  });
});

// The business's own words (Q9-b). The server sends the offer only through its last day and the parts only when shown
// (apps/api/test/gymPage.words.routes.test.ts); the page draws what it is sent, in the business's order, and nothing for a
// hidden part whatever arrives.
describe('Why choose us, the special offer and the questions (Q9-b)', () => {
  const WORDS = {
    highlights: [
      { title: 'Strength equipment', line: 'Free weights, racks and resistance machines' },
      { title: 'Open late', line: '' },
    ],
    questions: [
      { question: 'Can I visit before joining?', answer: 'Yes. Ask at the front desk for a free tour.' },
      { question: 'Is there parking?', answer: 'Free parking behind the gym.\n\nIt is lit at night.' },
    ],
    offer: { title: 'No joining fee in January', line: 'Join before the end of the month.', ends: '2027-01-31' },
  };
  const ids = () => [...document.querySelectorAll('section[id^="pg-"]')].map((s) => s.id);

  it('draws each part in the business’s order, the offer at the very top over the logo and the menu, and names them in the menu', async () => {
    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...PAGE, ...WORDS, parts: ['faq', 'about', 'highlights', 'facilities', 'hours'] } } });
    draw();
    await screen.findByRole('heading', { name: 'Why choose us' });
    expect(ids()).toEqual(['pg-offer', 'pg-faq', 'pg-about', 'pg-highlights', 'pg-facilities', 'pg-contact']);
    const offer = screen.getByRole('region', { name: 'Special offer' });
    expect(within(offer).getByText('No joining fee in January')).toBeTruthy();
    expect(within(offer).getByText('Join before the end of the month.')).toBeTruthy();
    // In the visitor's own way of writing dates: 31 January or January 31.
    expect(within(offer).getByText(/^Ends (31 January|January 31)/)).toBeTruthy();
    const menu = screen.getByRole('navigation', { name: 'Canal Street Gym menu' });
    // Kd, at the click-through: the offer above the logo and the menu's buttons, never under them.
    expect(offer.compareDocumentPosition(menu) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.querySelector('.pg-in').firstElementChild).toBe(offer);
    expect(within(menu).getAllByRole('link').map((a) => a.textContent)).toEqual(['Canal Street Gym', 'FAQ', 'About us', 'Why choose us', 'Facilities', 'Get in touch']);
    // A highlight with no line is its title alone.
    const highlights = document.getElementById('pg-highlights');
    expect(within(highlights).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Strength equipmentFree weights, racks and resistance machines', 'Open late']);
  });

  // Kd, at the click-through: "nothing happens when cliking in the offer". The whole band is one press, to where the menu's
  // own button goes, with that button's words at its end.
  it.each([
    ['a membership to join: Join, to the memberships', [GOLD], 'Join', '#pg-memberships'],
    ['only a free trial: Book a trial, to the memberships', [{ ...GOLD, ask: 'trial', free: true }], 'Book a trial', '#pg-memberships'],
    // The menu's own button is Get in touch just under the band: the band's says what it is for.
    ['no membership shown: Ask about this offer, to the form', [], 'Ask about this offer', '#pg-contact'],
  ])('pressing the offer: %s', async (_name, memberships, words, href) => {
    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...PAGE, ...WORDS, memberships } } });
    draw();
    const offer = await screen.findByRole('region', { name: 'Special offer' });
    const link = within(offer).getByRole('link');
    expect(link.getAttribute('href')).toBe(href);
    expect(link.textContent).toContain('No joining fee in January');
    expect(link.textContent.trim().endsWith(words)).toBe(true);
    const target = document.querySelector(href);
    target.scrollIntoView = vi.fn();
    fireEvent.click(link);
    expect(target.scrollIntoView).toHaveBeenCalledTimes(1);
  });

  // A tab left open past the offer's last day: coming back to it reads the page again, at most once a minute.
  it('a tab the visitor comes back to reads the page again: an offer the server no longer sends comes off', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-31T22:00:00Z') });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    try {
      api.getPublicGymPage.mockResolvedValue({ data: { page: { ...PAGE, ...WORDS } } });
      draw();
      await screen.findByRole('region', { name: 'Special offer' });
      api.getPublicGymPage.mockResolvedValue({ data: { page: { ...PAGE, ...WORDS, offer: null } } });
      // Back within the minute: not read again.
      vi.setSystemTime(new Date('2027-01-31T22:00:30Z'));
      act(() => document.dispatchEvent(new Event('visibilitychange')));
      expect(api.getPublicGymPage).toHaveBeenCalledTimes(1);
      // Back the next morning: read again, and the offer is gone; the rest of the page stays.
      vi.setSystemTime(new Date('2027-02-01T08:00:00Z'));
      act(() => document.dispatchEvent(new Event('visibilitychange')));
      await waitFor(() => expect(screen.queryByRole('region', { name: 'Special offer' })).toBeNull());
      expect(api.getPublicGymPage).toHaveBeenCalledTimes(2);
      expect(screen.getByRole('heading', { level: 1, name: 'Canal Street Gym' })).toBeTruthy();
      // Not read (the visitor offline): the page stays as it was.
      api.getPublicGymPage.mockRejectedValue(new Error('offline'));
      vi.setSystemTime(new Date('2027-02-01T09:00:00Z'));
      act(() => document.dispatchEvent(new Event('visibilitychange')));
      await waitFor(() => expect(api.getPublicGymPage).toHaveBeenCalledTimes(3));
      expect(screen.getByRole('heading', { level: 1, name: 'Canal Street Gym' })).toBeTruthy();
    } finally {
      // The page's own answer again, from Document.
      delete document.visibilityState;
      vi.useRealTimers();
    }
  });

  // Kd, at the click-through: "there are way too many get in touch multiple time". In sight at the top it is once: with no
  // membership it is the menu's own button and the top has none; with one, the top's own gives way where the menu names its
  // parts (gymPage.css, measured in the browser).
  it('says Get in touch once at the top: the menu’s button, or the top’s second button where the menu does not name it', async () => {
    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...PAGE, memberships: [] } } });
    draw();
    const menu = await screen.findByRole('navigation', { name: 'Canal Street Gym menu' });
    expect(within(menu).getAllByRole('link', { name: 'Get in touch' })).toHaveLength(1);
    const top = document.getElementById('pg-top');
    expect(within(top).queryByRole('link', { name: 'Get in touch' })).toBeNull();
    cleanup();

    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...PAGE, memberships: [GOLD] } } });
    draw();
    await screen.findByRole('navigation', { name: 'Canal Street Gym menu' });
    const withLines = document.getElementById('pg-top');
    expect(within(withLines).getByRole('link', { name: 'See memberships' })).toBeTruthy();
    expect(within(withLines).getByRole('link', { name: 'Get in touch' }).classList.contains('pg-top-touch')).toBe(true);
  });

  it('each question opens to its answer, its lines kept', async () => {
    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...PAGE, ...WORDS } } });
    draw();
    const faq = await screen.findByRole('heading', { name: 'FAQ' });
    const section = faq.closest('section');
    const parking = within(section).getByText('Is there parking?').closest('details');
    expect(parking.open).toBe(false);
    fireEvent.click(within(parking).getByText('Is there parking?'));
    expect(parking.open).toBe(true);
    expect(within(parking).getByText(/Free parking behind the gym\./).textContent).toBe('Free parking behind the gym.\n\nIt is lit at night.');
  });

  it('a hidden part is drawn nowhere, its words sent or not; no offer, no band', async () => {
    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...PAGE, ...WORDS, offer: null, parts: ['about', 'hours'] } } });
    draw();
    await screen.findByText('Friendly gym by the canal.');
    expect(ids()).toEqual(['pg-about', 'pg-contact']);
    for (const words of ['Why choose us', 'Strength equipment', 'FAQ', 'Can I visit before joining?', 'Special offer', 'No joining fee in January']) {
      expect(screen.queryByText(words)).toBeNull();
    }
  });

  it('a page sent before Q9-b, with none of the three, draws as it did', async () => {
    draw();
    await screen.findByText('Friendly gym by the canal.');
    expect(ids()).toEqual(['pg-about', 'pg-facilities', 'pg-contact']);
  });
});

describe('sections of the business’s own (Q10)', () => {
  const KIDS = '11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const LADIES = '22222222-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const HIDDEN = '33333333-cccc-4ccc-8ccc-cccccccccccc';
  const SECTIONS = [
    { id: KIDS, title: 'Kids classes', words: 'Saturdays 9 till 11.\n\nAges 6 to 12.' },
    { id: LADIES, title: 'Ladies hours', words: '' },
    { id: HIDDEN, title: 'Hidden one', words: 'Not for visitors.' },
  ];
  const ids = () => [...document.querySelectorAll('section[id^="pg-"]')].map((s) => s.id);

  it('the worst thing: a section is drawn only where the parts name it, with its own words and photos; one hidden is drawn nowhere, whatever else arrives', async () => {
    // The server sends a hidden section to nobody; sent anyway, with a photo of it, it is still drawn nowhere.
    const photos = placed([
      [A, KIDS],
      [B, HIDDEN],
    ]);
    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...PAGE, parts: ['about', KIDS, 'facilities', LADIES], sections: SECTIONS, photos } } });
    draw();
    await screen.findByRole('heading', { level: 2, name: 'Kids classes' });
    // Ladies hours has no words and no photo yet: not drawn, nor named in the menu.
    expect(ids()).toEqual(['pg-about', `pg-${KIDS}`, 'pg-facilities', 'pg-contact']);
    const kids = document.getElementById(`pg-${KIDS}`);
    expect([...kids.querySelectorAll('p')].map((p) => p.textContent)).toEqual(['Saturdays 9 till 11.', 'Ages 6 to 12.']);
    expect(within(kids).getByRole('img', { name: 'Canal Street Gym, Kids classes photo 1 of 1' }).getAttribute('src')).toContain(A);
    expect(within(kids).getByRole('list', { name: 'Kids classes photos' })).toBeTruthy();
    expect(screen.queryByText(/Hidden one|Not for visitors|Ladies hours/)).toBeNull();
    expect(screen.getAllByRole('img').map((img) => img.getAttribute('src')).some((src) => src.includes(B))).toBe(false);
    const menu = screen.getByRole('navigation', { name: 'Canal Street Gym menu' });
    expect(within(menu).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Canal Street Gym', '#pg-top'],
      ['About us', '#pg-about'],
      ['Kids classes', `#pg-${KIDS}`],
      ['Facilities', '#pg-facilities'],
      ['Get in touch', '#pg-contact'],
    ]);
    // A part the parts name that is not one of the business's sections is nothing.
    cleanup();
    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...PAGE, parts: ['about', HIDDEN], sections: [] } } });
    draw();
    await screen.findByText('Friendly gym by the canal.');
    expect(ids()).toEqual(['pg-about', 'pg-contact']);
  });

  it('the menu names as many parts as fit, in the page’s order: a long title from a wider page, or only in the foot', async () => {
    const long = { id: KIDS, title: 'Saturday morning gymnastics for children', words: 'Ages 6 to 12.' };
    /** The bar's names, each with the page's width it is named from: 760 px, or what its class says (`pg-nav-from-1240`). */
    const bar = (menu) => [...menu.querySelectorAll('.pg-nav-links a')].map((a) => [a.textContent, Number(/pg-nav-from-(\d+)/.exec(a.className)?.[1] ?? 760)]);
    const foot = () => within(screen.getByRole('navigation', { name: 'Canal Street Gym quick links' })).getAllByRole('link').map((a) => a.textContent);
    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...PAGE, parts: ['about', KIDS, 'facilities'], sections: [{ ...long, title: 'Kids classes' }] } } });
    draw();
    const menu = await screen.findByRole('navigation', { name: 'Canal Street Gym menu' });
    // No membership: the bar's own button is Get in touch, so the names have the room it would take.
    expect(bar(menu)).toEqual([
      ['About us', 760],
      ['Kids classes', 840],
      ['Facilities', 760],
    ]);
    cleanup();
    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...PAGE, parts: ['about', KIDS, LADIES, 'facilities'], sections: [long, { id: LADIES, title: 'Ladies hours', words: 'Ten till twelve.' }] } } });
    draw();
    const longMenu = await screen.findByRole('navigation', { name: 'Canal Street Gym menu' });
    expect(bar(longMenu)).toEqual([
      ['About us', 760],
      ['Saturday morning gymnastics for children', 1240],
      ['Ladies hours', 840],
      ['Facilities', 760],
    ]);
    cleanup();
    const more = [long, { id: LADIES, title: 'Women-only hours every weekday morning', words: 'Ten till twelve.' }];
    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...PAGE, parts: ['about', KIDS, LADIES, 'facilities'], sections: more } } });
    draw();
    const full = await screen.findByRole('navigation', { name: 'Canal Street Gym menu' });
    expect(bar(full)).toEqual([
      ['About us', 760],
      ['Saturday morning gymnastics for children', 1000],
      ['Facilities', 760],
    ]);
    // Those the bar has no room for are in the foot of the page, with every other part.
    expect(foot()).toEqual(['About us', 'Saturday morning gymnastics for children', 'Women-only hours every weekday morning', 'Facilities', 'Get in touch']);
  });
});

describe('the coaches and the classes (Q11)', () => {
  const SAM = { id: A, name: 'Sam O.', role: 'Head coach', words: 'Spin and strength since 2015.' };
  const JO = { id: B, name: 'Jo Ann Ward', role: '', words: '' };
  const coach = (id) => `coach:${id}`;
  const one = (over) => ({ day: '2027-01-11', startMinute: 420, minutes: 45, name: 'Spin', cancelled: false, online: false, coach: null, ...over });
  const TIMETABLE = {
    today: '2027-01-11',
    clockFormat: '24h',
    cutDays: ['2027-01-12'],
    kinds: [{ name: 'Spin', description: 'Forty-five minutes on the bike, to music.' }],
    classes: [
      one({ coach: 'Sam O.' }),
      one({ startMinute: 1080, name: 'Boxing', cancelled: true }),
      one({ startMinute: 1140, minutes: 60, name: 'Yoga online', online: true }),
      one({ day: '2027-01-12', startMinute: 600, name: 'Pilates' }),
    ],
  };
  const TEAM_PAGE = {
    ...PAGE,
    parts: ['about', 'classes', 'coaches'],
    coaches: [SAM, JO],
    timetable: TIMETABLE,
    photos: placed([
      [C, coach(A)],
      [D, 'about'],
    ]),
  };

  it('the worst thing: the coaches drawn are only those sent, while their part is shown, each with only their own photo', async () => {
    // A photo for a coach the server did not send (one it does not show) is drawn nowhere, nor is anybody while the part is
    // hidden, whatever else arrives.
    api.getPublicGymPage.mockResolvedValue({
      data: { page: { ...TEAM_PAGE, coaches: [JO], photos: placed([[C, coach(A)]]) } },
    });
    draw();
    const part = await screen.findByRole('heading', { name: 'Trainers' });
    expect(within(part.closest('section')).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Jo Ann Ward']);
    expect(screen.queryByRole('img', { name: 'Sam O.' })).toBeNull();
    expect(document.body.innerHTML).not.toContain(C);
    // Nor is anybody a business has not ticked, whatever else a page carries: the list with them is Your website's own.
    cleanup();
    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...TEAM_PAGE, coaches: [JO], team: [{ ...SAM, waiting: true }, { ...JO, waiting: false }], photos: placed([[C, coach(A)]]) } } });
    draw();
    await screen.findByRole('heading', { name: 'Trainers' });
    expect(screen.queryByText(/Sam O\.|Not shown/)).toBeNull();
    expect(document.body.innerHTML).not.toContain(C);
    // Nor named on the timetable, though the class arrived with the name.
    expect(screen.getByText('Spin', { selector: 'b' })).toBeTruthy();
    expect(screen.queryByText(/Sam O\./)).toBeNull();
    cleanup();
    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...TEAM_PAGE, parts: ['about', 'classes'] } } });
    draw();
    await screen.findByText('Friendly gym by the canal.');
    expect(document.getElementById('pg-coaches')).toBeNull();
    expect(screen.queryByText(/Sam O\.|Jo Ann Ward|Head coach/)).toBeNull();
    // Hidden, the timetable names nobody: the server sends it without them, and a coach's name that arrives is not drawn.
    expect(screen.getByText('Spin', { selector: 'b' })).toBeTruthy();
    expect(screen.queryByText(/Sam O\./)).toBeNull();
    expect(document.body.innerHTML).not.toContain(C);
  });

  it('each coach with their photo or initials, their name, role and words, under the business kind’s word, and in the menu', async () => {
    api.getPublicGymPage.mockResolvedValue({ data: { page: TEAM_PAGE } });
    draw();
    const part = (await screen.findByRole('heading', { name: 'Trainers' })).closest('section');
    expect(part.id).toBe('pg-coaches');
    expect(within(part).getByRole('img', { name: 'Sam O.' }).getAttribute('src')).toContain(C);
    expect(within(part).getByText('Head coach')).toBeTruthy();
    expect(within(part).getByText('Spin and strength since 2015.')).toBeTruthy();
    // No photo: their initials, first and last names.
    expect(within(part).getByText('JW')).toBeTruthy();
    const menu = screen.getByRole('navigation', { name: 'Canal Street Gym menu' });
    expect(within(menu).getByRole('link', { name: 'Trainers' }).getAttribute('href')).toBe('#pg-coaches');
    cleanup();
    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...TEAM_PAGE, orgType: 'yoga_studio' } } });
    draw();
    expect((await screen.findByRole('heading', { name: 'Teachers' })).closest('section').id).toBe('pg-coaches');
    cleanup();
    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...TEAM_PAGE, orgType: 'clinic' } } });
    draw();
    expect(await screen.findByRole('heading', { name: 'Our team' })).toBeTruthy();
  });

  it('the classes: today’s first, each with its time, length and coach; cancelled and online said; another day one press away', async () => {
    api.getPublicGymPage.mockResolvedValue({ data: { page: TEAM_PAGE } });
    draw();
    const part = (await screen.findByRole('heading', { name: 'Classes', level: 2 })).closest('section');
    const days = within(part).getByRole('group', { name: 'Pick a day' });
    // The date in the visitor's own order (the day or the month first), as the day's heading has it.
    const short = (d) => (/^Today, Monday 11 January$/.test(within(part).getAllByRole('heading', { level: 3 })[0].textContent) ? `${d} Jan` : `Jan ${d}`);
    expect(within(days).getAllByRole('button').map((b) => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([
      [`Today${short(11)}`, 'true'],
      [`Tomorrow${short(12)}`, 'false'],
      [`Wed${short(13)}`, 'false'],
      [`Thu${short(14)}`, 'false'],
      [`Fri${short(15)}`, 'false'],
      [`Sat${short(16)}`, 'false'],
      [`Sun${short(17)}`, 'false'],
    ]);
    const rows = () => within(part).getAllByRole('listitem').filter((li) => li.classList.contains('pg-class')).map((li) => li.textContent);
    expect(rows()).toEqual(['07:00–07:45Spin45 min · with Sam O.', '18:00–18:45Boxing45 minCancelled', '19:00–20:00Yoga online1 hrOnline']);
    expect(within(part).getByText('Forty-five minutes on the bike, to music.')).toBeTruthy();
    expect(within(part).queryByText(/more classes than are shown/)).toBeNull();
    fireEvent.click(within(days).getByRole('button', { name: /^Tomorrow/ }));
    expect(rows()).toEqual(['10:00–10:45Pilates45 min']);
    // A day with more classes than the page lists says so.
    expect(within(part).getByText('This day has more classes than are shown here. Get in touch to ask about the rest.')).toBeTruthy();
    fireEvent.click(within(days).getByRole('button', { name: /^Wednesday/ }));
    expect(within(part).getByText('No classes on this day.')).toBeTruthy();
    expect(within(part).getByRole('link', { name: 'Ask about a class' }).getAttribute('href')).toBe('#pg-contact');
  });

  it('no classes this week, or the part hidden: no Classes part and no name for it in the menu', async () => {
    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...TEAM_PAGE, timetable: { ...TIMETABLE, classes: [], kinds: [] } } } });
    draw();
    await screen.findByText('Friendly gym by the canal.');
    expect(document.getElementById('pg-classes')).toBeNull();
    expect(within(screen.getByRole('navigation', { name: 'Canal Street Gym menu' })).queryByRole('link', { name: 'Classes' })).toBeNull();
    cleanup();
    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...TEAM_PAGE, parts: ['about', 'coaches'] } } });
    draw();
    await screen.findByText('Friendly gym by the canal.');
    expect(document.getElementById('pg-classes')).toBeNull();
    expect(screen.queryByText('Spin')).toBeNull();
  });
});

describe('Report this page (Q6; Kd, 2026-12-12)', () => {
  it('opens a form under itself: a reason, a few words and Send report, for this page; the address is words, never a button', async () => {
    api.reportPage.mockResolvedValue({ data: { received: true } });
    draw();
    const report = await screen.findByRole('button', { name: 'Report this page' });
    expect(report.closest('footer')).not.toBeNull();
    // The form's own robot check, beside the enquiry form's.
    await waitFor(() => expect(turnstile.render).toHaveBeenCalledTimes(1));
    fireEvent.click(report);
    await waitFor(() => expect(turnstile.render).toHaveBeenCalledTimes(2));
    const form = screen.getByRole('form', { name: 'Report this page to KWAZO' });
    // Kd: "no email button will be shown the email adress they know how to email"; named without a title.
    expect(within(form).queryByRole('link')).toBeNull();
    expect(form.textContent).toContain('You can also email us at support@getkwazo.com.');
    // Who handles complaints is named in the Terms of Use, not on every page (Kd: "is it really needed to be mention ?").
    expect(form.textContent).not.toContain('Kautilya');
    expect(form.textContent).not.toContain('Officer');
    // A reason first; nothing is sent without one.
    fireEvent.click(within(form).getByRole('button', { name: 'Send report' }));
    expect(within(form).getByRole('alert').textContent).toBe("Choose what's wrong with this page.");
    expect(api.reportPage).not.toHaveBeenCalled();
    fireEvent.click(within(form).getByRole('radio', { name: "It's a scam or asks for payment details" }));
    fireEvent.change(within(form).getByLabelText('Tell us more (optional)'), { target: { value: '  Asks for UPI before the trial.  ' } });
    pass('tok-r');
    fireEvent.click(within(form).getByRole('button', { name: 'Send report' }));
    expect(await screen.findByText("Thank you. We've received your report and will look into it within 24 hours.")).toBeTruthy();
    // The page is the one it was sent from: no address is typed or sent.
    expect(api.reportPage).toHaveBeenCalledWith('canal-street-gym', { reason: 'scam', details: 'Asks for UPI before the trial.', robotToken: 'tok-r' });
  });
});
