// Your card and your visits (ROADMAP Stage 2 item 29, Q4 with Q5), in Your website's side panel.
//
// THE WORST THING THIS SCREEN COULD DO: hand the business a card that opens another business's website, or none, or print on
// it what its website does not say. So the first test: the card is drawn for this business's own address, from its website as
// visitors see it, and Download waits until the drawing (whose QR is read back, websiteCard.test.js) is done. Then the
// business's picks, the buttons that open the exact part to change, the button only while the website is live, and the
// visits counted from each place.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const api = {
  getGymPage: vi.fn(),
  setGymPage: vi.fn(),
  getHours: vi.fn(),
  getWebsiteVisits: vi.fn(),
};
vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, orgService: api };
});
/** The drawing itself is the browser's (and websiteCard.test.js reads its QR back); here it is done at once, and says what it
 *  was asked to draw. */
const drawn = vi.hoisted(() => ({ cards: [], room: null }));
vi.mock('./websiteCardDraw', () => ({
  makeCard: vi.fn((canvas, card) => {
    drawn.cards.push(card);
    canvas.width = 1080;
    canvas.height = 1080;
    return Promise.resolve({ link: `${card.address}?from=${card.size}`, width: 1080, height: 1080, highlights: drawn.room ?? card.words.highlights.length });
  }),
}));
const current = vi.hoisted(() => ({ org: null }));
vi.mock('./useConsoleOrg', () => ({ useConsoleOrg: () => ({ loading: false, error: null, org: current.org, notFound: false, reload: () => {} }) }));

const ConsoleGymPage = (await import('./GymPageEditor')).default;

const GYM = '11111111-1111-4111-8111-111111111111';
const ORG = { id: GYM, name: 'Iron House', slug: 'iron-house', city: 'Leeds', country: 'GB', orgType: 'gym', timezone: 'Europe/London', privileges: ['org.manage', 'members.confirm'] };
const ADDRESS = 'https://kwazo.fyi/iron-house';
const PHOTO = '33333333-3333-4333-8333-333333333333';
const HIDDEN_PHOTO = '44444444-4444-4444-8444-444444444444';
const LOGO = '55555555-5555-4555-8555-555555555555';
/** The business's saved website, as staff read it signed in: what the card is made from. */
const PAGE = {
  shown: true,
  headline: 'Train hard, feel strong',
  about: '',
  facilities: [],
  ownFacilities: [],
  photos: [],
  logo: null,
  slug: 'iron-house',
  address: ADDRESS,
  mayChange: true,
  setUp: true,
  look: 'calm',
  colour: 'teal',
  parts: ['highlights', 'contact'],
  memberships: [],
  offer: { title: 'First month half price', line: '', ends: '2099-01-31' },
  highlights: [
    { title: 'Open 24/7', line: '' },
    { title: 'Free parking', line: '' },
    { title: 'Personal training', line: '' },
    { title: 'Sauna', line: '' },
  ],
  reach: { address: true, phone: true, whatsapp: false, email: false },
  contact: { address: '12 Mill Road, Leeds', phone: '0113 496 0000', email: 'hello@ironhouse.example', whatsapp: null },
};
/** Pictures fetched for the card: by address, what each answers (a picture, or a failure). */
const fetched = vi.hoisted(() => ({ urls: [], fail: new Set() }));
const stubPictures = () => {
  fetched.urls = [];
  fetched.fail = new Set();
  vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
    fetched.urls.push({ url: String(url), credentials: init?.credentials });
    const fail = [...fetched.fail].some((part) => String(url).includes(part));
    return Promise.resolve({ ok: !fail, status: fail ? 500 : 200, blob: () => Promise.resolve(new Blob(['x'])) });
  });
  window.createImageBitmap = vi.fn(() => Promise.resolve({ width: 1200, height: 800, close: vi.fn() }));
};
const VISITS = {
  from: '2026-11-20',
  to: '2026-12-19',
  rows: [
    { source: 'print', opened: 12, asked: 2 },
    { source: 'post', opened: 8, asked: 1 },
    { source: 'link', opened: 30, asked: 4 },
    { source: 'other', opened: 5, asked: 0 },
  ],
};

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
  drawn.cards = [];
  drawn.room = null;
  api.getHours.mockResolvedValue({ data: { hours: null } });
  api.getWebsiteVisits.mockResolvedValue({ data: { visits: VISITS } });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn() });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete window.createImageBitmap;
});

const drawPage = (page = PAGE, org = {}) => {
  api.getGymPage.mockResolvedValue({ data: { page } });
  current.org = { ...ORG, ...org };
  return render(
    <MemoryRouter initialEntries={['/console/iron-house/page']}>
      <Routes>
        <Route path="/console/:orgSlug/page" element={<ConsoleGymPage />} />
      </Routes>
    </MemoryRouter>,
  );
};
const openCard = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Get your card' }));
  return await screen.findByTestId('card-panel');
};
/** The last card drawn for the box, never the small picture of it beside Get your card. */
const lastCard = () => drawn.cards.filter((card) => !card.sketch).at(-1);

describe('the worst thing: a card for another website, or saying what the website does not', () => {
  it('draws the card for this business’s own address, from its website as visitors see it, and Download waits for the drawing', async () => {
    drawPage();
    const panel = await openCard();
    await waitFor(() => expect(lastCard()).toBeDefined());
    expect(lastCard()).toMatchObject({ address: ADDRESS, slug: 'iron-house', design: 'calm', size: 'print', name: 'Iron House', colour: 'teal', country: 'GB' });
    expect(lastCard().words).toEqual({
      hook: { title: 'First month half price', sub: expect.stringMatching(/January 31/) },
      scan: 'Scan to visit',
      highlights: ['Open 24/7', 'Free parking', 'Personal training'],
      place: '12 Mill Road, Leeds',
      phone: '0113 496 0000',
      whatsapp: false,
    });
    await waitFor(() => expect(within(panel).getByRole('button', { name: /Download/ }).disabled).toBe(false));
    expect(within(panel).getByText('Checked: its QR code opens kwazo.fyi/iron-house.')).toBeTruthy();
    expect(screen.getAllByTestId('card-preview').length).toBeGreaterThan(0);
    expect(within(panel).queryByTestId('card-left-off')).toBeNull();
  });

  it('what the website hides is never on the card: a photo of a part not shown, the email, a hidden phone, an offer that ended', async () => {
    stubPictures();
    drawPage({
      ...PAGE,
      photos: [
        { id: HIDDEN_PHOTO, place: 'facilities', width: 1200, height: 800, small: null, uploadKey: HIDDEN_PHOTO },
        { id: PHOTO, place: 'main', width: 1200, height: 800, small: null, uploadKey: PHOTO },
      ],
      reach: { address: true, phone: false, whatsapp: false, email: true },
      offer: { title: 'Summer deal', line: '', ends: '2020-08-31' },
    });
    const panel = await openCard();
    await waitFor(() => expect(lastCard()).toBeDefined());
    expect(within(panel).getAllByRole('button', { name: /^Photo \d of \d$/ })).toHaveLength(1);
    expect(lastCard().words).toMatchObject({ hook: { title: 'Train hard, feel strong', sub: null }, place: '12 Mill Road, Leeds', phone: null });
    expect(JSON.stringify(lastCard().words)).not.toMatch(/hello@ironhouse|Summer deal/);
    expect(fetched.urls.map((one) => one.url).join(' ')).not.toContain(HIDDEN_PHOTO);
  });

  it('the photo and logo are read through the business’s own signed-in address, never the website’s, once each however often the card is drawn', async () => {
    stubPictures();
    drawPage({ ...PAGE, photos: [{ id: PHOTO, place: 'main', width: 1200, height: 800, small: null, uploadKey: PHOTO }], logo: { id: LOGO, width: 400, height: 200 } });
    const panel = await openCard();
    await waitFor(() => expect(lastCard()?.photo).toBeTruthy());
    fireEvent.click(within(panel).getByRole('radio', { name: 'To post' }));
    fireEvent.click(within(panel).getByRole('radio', { name: 'Clean' }));
    await waitFor(() => expect(lastCard()).toMatchObject({ design: 'clean', size: 'post' }));
    const photoReads = fetched.urls.filter((one) => one.url.endsWith(`/v1/orgs/${GYM}/page/photos/${PHOTO}`));
    const logoReads = fetched.urls.filter((one) => one.url.endsWith(`/v1/orgs/${GYM}/page/logo/${LOGO}`));
    // The small picture beside Get your card reads them once too: twice each at most, never once per drawing.
    expect(photoReads.length).toBeGreaterThanOrEqual(1);
    expect(photoReads.length).toBeLessThanOrEqual(2);
    expect(logoReads.length).toBeLessThanOrEqual(2);
    expect(fetched.urls.every((one) => one.credentials === 'include' && !one.url.includes('/v1/public/'))).toBe(true);
    expect(within(panel).getByRole('button', { name: 'Photo 1 of 1' }).querySelector('img').getAttribute('src')).toContain(`/v1/orgs/${GYM}/page/photos/${PHOTO}`);
  });

  it('a photo that could not be loaded says so, with Try again, which reads it again', async () => {
    stubPictures();
    fetched.fail.add(PHOTO);
    drawPage({ ...PAGE, photos: [{ id: PHOTO, place: 'main', width: 1200, height: 800, small: null, uploadKey: PHOTO }] });
    const panel = await openCard();
    const missing = await within(panel).findByTestId('card-picture-missing');
    expect(missing.textContent).toContain('Your photo could not be loaded, so your card shows your colour.');
    expect(lastCard().photo).toBeNull();
    fetched.fail.clear();
    fireEvent.click(within(missing).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(lastCard().photo).toBeTruthy());
    expect(within(panel).queryByTestId('card-picture-missing')).toBeNull();
  });

  it('a point ticked that the design has no room for is named, never left off without a word', async () => {
    drawn.room = 2;
    drawPage();
    const panel = await openCard();
    expect((await within(panel).findByTestId('card-left-off')).textContent).toBe(
      'Personal training is left off: only 2 fit on this card with your name. Untick one to choose, or try another design.',
    );
    drawn.room = 0;
    fireEvent.click(within(panel).getByRole('radio', { name: 'To post' }));
    await waitFor(() =>
      expect(within(panel).getByTestId('card-left-off').textContent).toBe('This design has no room for Why choose us at this size. Try another design or size to show them.'),
    );
  });

  it('a card that could not be drawn is never downloaded, and says so', async () => {
    const { makeCard } = await import('./websiteCardDraw');
    makeCard.mockImplementationOnce(() => Promise.reject(new Error('the QR did not read back')));
    drawPage();
    const panel = await openCard();
    await within(panel).findByText('Your card could not be made. Please try again.');
    expect(within(panel).getByRole('button', { name: /Download/ }).disabled).toBe(true);
  });
});

describe('the business picks, never types', () => {
  it('another design and size, another big line, other points, no phone: each drawn as picked', async () => {
    drawPage();
    const panel = await openCard();
    await waitFor(() => expect(lastCard()).toBeDefined());
    fireEvent.click(within(panel).getByRole('radio', { name: 'Big photo' }));
    fireEvent.click(within(panel).getByRole('radio', { name: 'To post' }));
    expect(within(panel).getByText('A square picture for Instagram, Facebook and WhatsApp.')).toBeTruthy();
    fireEvent.click(within(panel).getByRole('button', { name: /Train hard, feel strong/ }));
    // Three points are ticked: a fourth waits until one is taken off.
    expect(within(panel).getByRole('checkbox', { name: 'Sauna' }).disabled).toBe(true);
    fireEvent.click(within(panel).getByRole('checkbox', { name: 'Free parking' }));
    fireEvent.click(within(panel).getByRole('checkbox', { name: 'Sauna' }));
    fireEvent.click(within(panel).getByRole('checkbox', { name: 'Phone' }));
    await waitFor(() => expect(lastCard().words.phone).toBeNull());
    expect(lastCard()).toMatchObject({ design: 'photo', size: 'post' });
    expect(lastCard().words.hook).toEqual({ title: 'Train hard, feel strong', sub: null });
    expect(lastCard().words.highlights).toEqual(['Open 24/7', 'Personal training', 'Sauna']);
    expect(lastCard().words.place).toBe('12 Mill Road, Leeds');
    fireEvent.click(within(panel).getByRole('button', { name: /No big line, just your name/ }));
    await waitFor(() => expect(lastCard().words.hook).toBeNull());
  });

  it('Change the offer opens the website’s special offer box, and Back to your card comes back with the choices as left', async () => {
    drawPage();
    let panel = await openCard();
    await waitFor(() => expect(lastCard()).toBeDefined());
    fireEvent.click(within(panel).getByRole('radio', { name: 'To post' }));
    fireEvent.click(within(panel).getByRole('button', { name: 'Change the offer' }));
    expect(await screen.findByRole('group', { name: 'Change special offer' })).toBeTruthy();
    expect(screen.queryByTestId('card-panel')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Back to your card/ }));
    panel = await screen.findByTestId('card-panel');
    await waitFor(() => expect(within(panel).getByRole('radio', { name: 'To post' }).getAttribute('aria-checked')).toBe('true'));
    // Done does the same; a part pressed on the website itself goes back to all of it, as before.
    fireEvent.click(within(panel).getByRole('button', { name: 'Change Why choose us' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Done' }));
    expect(await screen.findByTestId('card-panel')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /All of your website/ }));
    expect(await screen.findByRole('button', { name: 'Get your card' })).toBeTruthy();
  });

  it('with changes not saved, says the card shows the website as it is live', async () => {
    drawPage();
    await screen.findByRole('button', { name: 'Get your card' });
    fireEvent.click(screen.getByRole('radio', { name: 'Bold' }));
    const panel = await openCard();
    expect(within(panel).getByText('Your card shows your website as it is live. Save your changes to see them on your card.')).toBeTruthy();
  });

  it('staff who may not change the website get the card, with no Change buttons', async () => {
    drawPage({ ...PAGE, mayChange: false }, { privileges: ['members.confirm'] });
    const panel = await openCard();
    await waitFor(() => expect(lastCard()).toBeDefined());
    expect(within(panel).queryByRole('button', { name: /Change|Add/ })).toBeNull();
  });
});

describe('Your card is seen first: a box of its own at the top, with a picture of the business’s own card', () => {
  it('above the link, with the picture drawn from its own website, square, for its own address', async () => {
    stubPictures();
    {
      drawPage();
      const box = await screen.findByTestId('your-card');
      const link = screen.getByLabelText('Link to your website');
      expect(box.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(within(box).getByRole('heading', { name: 'Your card' })).toBeTruthy();
      expect(within(box).getByRole('button', { name: 'Get your card' }).className).toContain('c-btn-p');
      expect(await within(box).findByTestId('your-card-picture', {}, { timeout: 3000 })).toBeTruthy();
      const sketch = drawn.cards.find((card) => card.sketch);
      expect(sketch).toMatchObject({ address: ADDRESS, slug: 'iron-house', design: 'calm', size: 'post', name: 'Iron House' });
      expect(sketch.words.hook.title).toBe('First month half price');
    }
  });

  it('a browser that cannot draw the card shows the QR sign instead, and the box still opens the card', async () => {
    drawPage();
    const box = await screen.findByTestId('your-card');
    expect(within(box).queryByTestId('your-card-picture')).toBeNull();
    fireEvent.click(within(box).getByRole('button', { name: 'Get your card' }));
    expect(await screen.findByTestId('card-panel')).toBeTruthy();
  });
});

describe('Get your card only while the website is live', () => {
  it('not published: a line to publish first, and no button', async () => {
    drawPage({ ...PAGE, shown: false });
    expect(await screen.findByText('Publish your website to get its card: a poster with a QR code that opens your website.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Get your card' })).toBeNull();
  });

  it('taken down by KWAZO: no card at all', async () => {
    drawPage({ ...PAGE, takenDownAt: '2026-12-10T10:00:00Z' });
    await screen.findByTestId('website-taken-down');
    expect(screen.queryByText(/Your card/)).toBeNull();
  });

  it('the link to copy carries its word, and Open opens the website with the word that keeps the business’s own look uncounted', async () => {
    drawPage();
    const box = await screen.findByLabelText('Link to your website');
    expect(box.value).toBe(`${ADDRESS}?from=link`);
    expect(screen.getByRole('link', { name: /Open/ }).getAttribute('href')).toBe(`${ADDRESS}?from=yours`);
  });
});

describe('Visits in the last 30 days', () => {
  it('the totals in big numbers, then each place on its own line with its visits and who asked to join', async () => {
    drawPage();
    const box = await screen.findByTestId('website-visits');
    await within(box).findByRole('table');
    expect(within(box).getByRole('heading', { name: 'Visits in the last 30 days' })).toBeTruthy();
    expect(within(box).getByTestId('visits-total').textContent).toBe('55Visits');
    expect(within(box).getByTestId('asked-total').textContent).toBe('7Asked to join');
    const rows = within(box)
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.textContent);
    expect(rows).toEqual(['Printed card122', 'Card posted online81', 'Your link304', 'Other50']);
    // Each place's bar is its share of the most visits from one place.
    const bars = [...box.querySelectorAll('.c-visit-bar > span')].map((bar) => bar.style.width);
    expect(bars).toEqual(['40%', '27%', '100%', '17%']);
    expect(api.getWebsiteVisits).toHaveBeenCalledWith(GYM);
  });

  it('none yet: zeros, and a line saying how visits come', async () => {
    api.getWebsiteVisits.mockResolvedValue({ data: { visits: { ...VISITS, rows: VISITS.rows.map((row) => ({ ...row, opened: 0, asked: 0 })) } } });
    drawPage();
    expect(await screen.findByText('No visits yet. Share your card or your link, and you will see here where your visitors come from.')).toBeTruthy();
  });

  it('back from the website in the same tab, the page restored as it was: read again at once', async () => {
    drawPage();
    await screen.findByTestId('website-visits');
    await waitFor(() => expect(api.getWebsiteVisits).toHaveBeenCalledTimes(1));
    const shown = (persisted) => Object.assign(new Event('pageshow'), { persisted });
    await act(async () => window.dispatchEvent(shown(false)));
    expect(api.getWebsiteVisits).toHaveBeenCalledTimes(1);
    await act(async () => window.dispatchEvent(shown(true)));
    await waitFor(() => expect(api.getWebsiteVisits).toHaveBeenCalledTimes(2));
  });

  it('read again when staff come back to the window', async () => {
    drawPage();
    await screen.findByTestId('website-visits');
    await waitFor(() => expect(api.getWebsiteVisits).toHaveBeenCalledTimes(1));
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 61_000);
    await act(async () => document.dispatchEvent(new Event('visibilitychange')));
    await waitFor(() => expect(api.getWebsiteVisits).toHaveBeenCalledTimes(2));
  });
});
