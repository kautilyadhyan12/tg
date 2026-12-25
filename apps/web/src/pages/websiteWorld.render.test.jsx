// Showroom and Drive with their 3D place on the page (ROADMAP Stage 2 item 29, Q13-d).
//
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: hide a price or a Join behind a picture that moves, or show something the business
// chose to hide. `websiteStyles.render.test.jsx` holds the two to Clean before the place has come; here it has come, is driven, fails, and is
// made again, and a visitor is still given exactly what the same website gives in Clean.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { GymPageView } from './GymPublicPage';
import { WHOLE, given } from './websiteTestPage';

/** The place as the page has it, but for its drawing. */
const place = vi.hoisted(() => ({ runs: [], head: null, under: null, fails: false }));
vi.mock('./websiteWorldRun', () => ({
  runWorld: (desk, told) => {
    const one = { desk, told, stopped: false };
    place.runs.push(one);
    if (place.fails) {
      told.failed();
      return () => {};
    }
    const style = told.makes(place.head);
    desk.run = { wake: () => {}, style: () => style, photoAt: () => place.under, onDrawn: (tell) => (place.told = tell) };
    told.ready();
    return () => {
      one.stopped = true;
      desk.run = null;
    };
  },
}));

// Opened by Node: this test's browser cannot (`websiteWorld.test.js` opens every one as the page does).
const file = gunzipSync(readFileSync('src/assets/website/drive/gym/place.world'));
place.head = JSON.parse(file.subarray(4, 4 + file.readUInt32LE(0)).toString());

let less;
beforeEach(() => {
  less = false;
  Object.assign(place, { runs: [], under: null, fails: false });
  vi.stubGlobal('matchMedia', (query) => ({ matches: query.includes('prefers-reduced-motion') && less, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 1000, bottom: 600, width: 1000, height: 600, x: 0, y: 0 });
});
afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await new Promise((done) => setTimeout(done));
});

const id = (n) => `77777777-7777-4777-8777-${String(n).padStart(12, '0')}`;
const withWheel = (n) => ({ ...WHOLE, photos: [...WHOLE.photos, ...Array.from({ length: n }, (_, i) => ({ id: id(i), place: 'wheel', width: 1600, height: 900 }))] });
const view = (page, look) => <GymPageView page={{ ...page, look }} photos={page.photos.map((p) => ({ ...p, key: p.id, src: `/photos/${p.id}`, alt: `Photo ${p.id}` }))} logoSrc={null} send={() => {}} />;
/** The page with its place come. */
const come = async (page, look) => {
  const { rerender } = render(view(page, look));
  await waitFor(() => expect(place.runs.length).toBeGreaterThan(0));
  await act(async () => {});
  return { again: (next) => rerender(view(next, look)) };
};
const root = () => document.querySelector('.pg-in');
const pin = () => document.querySelector('.pg-pin');
const press = (el, type, x, y, more = {}) => {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
  for (const [name, value] of Object.entries({ pointerType: 'mouse', isPrimary: true, pointerId: 1, ...more })) Object.defineProperty(e, name, { value });
  fireEvent(el, e);
};
const clean = (page) => {
  render(view(page, 'clean'));
  const all = given();
  cleanup();
  return all;
};

describe('the worst thing: with the place on the page a visitor is given what the same website gives in Clean', () => {
  it.each([
    ['showroom', 'the whole website', WHOLE, []],
    ['drive', 'the whole website', WHOLE, ['Drive it yourself']],
    ['showroom', 'with memberships hidden', { ...WHOLE, parts: WHOLE.parts.filter((one) => one !== 'memberships') }, []],
    ['drive', 'with memberships hidden', { ...WHOLE, parts: WHOLE.parts.filter((one) => one !== 'memberships') }, ['Drive it yourself']],
    ['showroom', 'with every part hidden', { ...WHOLE, coaches: [], parts: [] }, []],
    ['drive', 'with every part hidden', { ...WHOLE, coaches: [], parts: [] }, ['Drive it yourself']],
  ])('%s, %s: every word, photo, link and button, and its own one button', async (look, _, page, own) => {
    const want = clean(page);
    await come(page, look);
    expect(root().dataset.motion).toBe('on');
    const got = given();
    expect(got.buttons).toEqual([...want.buttons, ...own].sort());
    expect(got.words).toEqual([...want.words, ...own].sort());
    expect({ ...got, buttons: [], words: [] }).toEqual({ ...want, buttons: [], words: [] });
  });

  it.each(['showroom', 'drive'])('%s, where the place cannot be drawn: the still page, whole, and nothing waits', async (look) => {
    const want = clean(WHOLE);
    place.fails = true;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    render(view(WHOLE, look));
    await vi.waitFor(() => expect(place.runs).toHaveLength(1), { timeout: 5000 });
    act(() => vi.advanceTimersByTime(400));
    vi.useRealTimers();
    expect(root().dataset.motion).toBe('off');
    expect(given()).toEqual(want);
    expect(document.querySelectorAll("[data-rise='wait'], .pg-stop")).toHaveLength(0);
  });

  it.each(['showroom', 'drive'])('%s, for a device that asks for less motion: no place is fetched at all', async (look) => {
    less = true;
    render(view(WHOLE, look));
    await act(async () => {});
    expect(place.runs).toHaveLength(0);
    expect(document.querySelectorAll('canvas')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Drive it yourself' })).toBeNull();
  });
});

describe('driving', () => {
  const start = async (page = WHOLE) => {
    const drawn = await come(page, 'drive');
    fireEvent.click(screen.getByRole('button', { name: 'Drive it yourself' }));
    return { ...drawn, desk: place.runs.at(-1).desk };
  };
  const seen = (el) => el.style.visibility === 'visible' && el.style.opacity === '1';
  const stops = () => [...document.querySelectorAll('.pg-stop')];

  it('says how, in words for keys and for a thumb, and the same button stops it', async () => {
    const { desk } = await start();
    expect(screen.getByRole('status').textContent).toContain('You are driving');
    expect(screen.getByText(/arrow keys/)).toBeTruthy();
    expect(screen.getByText(/thumb/)).toBeTruthy();
    expect(desk.run.style().driving()).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Stop driving' }));
    expect(desk.run.style().driving()).toBe(false);
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByRole('button', { name: 'Drive it yourself' })).toBeTruthy();
  });

  it('by the cards it shows the memberships, each price with its own, and further off none', async () => {
    const { desk } = await start();
    expect(stops().some(seen)).toBe(false);
    expect(pin().dataset.near).toBe('no');
    desk.run.style().take(0.5, desk.stops);
    act(() => place.told());
    expect(stops().map(seen)).toEqual([false, true, false, false]);
    expect([...stops()[1].querySelectorAll('li')].map((li) => [...li.children].map((one) => one.textContent))).toEqual([['Gold Monthly', '£45.00 every month'], ['Free week', 'Free']]);
    expect(pin().dataset.near).toBe('yes');
    desk.run.style().take(0, desk.stops);
    act(() => place.told());
    expect(stops().some(seen)).toBe(false);
  });

  it('memberships hidden by the business: driving never shows a price', async () => {
    const { desk } = await start({ ...WHOLE, parts: WHOLE.parts.filter((one) => one !== 'memberships') });
    for (let i = 0; i <= 20; i += 1) {
      desk.run.style().take(i / 20, desk.stops);
      act(() => place.told());
    }
    expect(document.body.textContent).not.toContain('£45.00');
  });

  it('the arrow keys drive and do not scroll; a letter typed in the form, or a shortcut, is left alone', async () => {
    const { desk } = await start();
    const { keys } = desk.hand;
    // `fireEvent` answers false where the page kept the key for itself.
    expect(fireEvent.keyDown(window, { key: 'ArrowUp' })).toBe(false);
    expect([...keys]).toEqual(['on']);
    fireEvent.keyUp(window, { key: 'ArrowUp' });
    expect([...keys]).toEqual([]);
    expect(fireEvent.keyDown(window, { key: 'a', ctrlKey: true })).toBe(true);
    const field = document.querySelector('#pg-contact input, #pg-contact textarea');
    expect(fireEvent.keyDown(field, { key: 'w' })).toBe(true);
    expect(fireEvent.keyDown(window, { key: 'Tab' })).toBe(true);
    expect([...keys]).toEqual([]);
    // The window left with a key down: nobody drives on.
    fireEvent.keyDown(window, { key: 'd' });
    fireEvent.blur(window);
    expect([...keys]).toEqual([]);
  });

  it.each([
    ['a scroll', () => fireEvent.scroll(document)],
    ['Escape', () => fireEvent.keyDown(window, { key: 'Escape' })],
  ])('%s gives the car back, the name stands there again, and the keys are the page’s', async (_, stop) => {
    const { desk } = await start();
    fireEvent.keyDown(window, { key: 'ArrowUp' });
    act(() => stop());
    expect(desk.run.style().driving()).toBe(false);
    expect(document.querySelector('.pg-opening').style.visibility).toBe('');
    expect(document.querySelector('.pg-opening').style.pointerEvents).toBe('');
    expect(desk.hand.keys.size).toBe(0);
    expect(fireEvent.keyDown(window, { key: 'ArrowUp' })).toBe(true);
    expect(pin().dataset.driving).toBeUndefined();
  });

  it('a thumb pulls from where it is put down, the mouse from the car; let go, nothing pulls', async () => {
    const { desk } = await start();
    press(pin(), 'pointerdown', 300, 400, { pointerType: 'touch' });
    expect(desk.hand.pull).toEqual([0, 0]);
    press(pin(), 'pointermove', 340, 380, { pointerType: 'touch' });
    expect(desk.hand.pull).toEqual([40, -20]);
    press(pin(), 'pointerup', 340, 380, { pointerType: 'touch' });
    expect(desk.hand.pull).toBeNull();
    press(pin(), 'pointerdown', 840, 400);
    expect(desk.hand.pull).toEqual([200, 100]);
    press(pin(), 'pointercancel', 840, 400);
    expect(desk.hand.pull).toBeNull();
  });

  it('a link in the words is still a link: pressed, it is not a pull', async () => {
    const { desk } = await start();
    press(document.querySelector('.pg-stop a'), 'pointerdown', 100, 400);
    expect(desk.hand.pull).toBeNull();
  });

  it('the place is made again while they drive (Your website): nobody is left driving in the old one', async () => {
    const { again } = await start();
    again({ ...WHOLE, name: 'Canal Street Strength' });
    await waitFor(() => expect(place.runs).toHaveLength(2));
    await act(async () => {});
    expect(place.runs[0].stopped).toBe(true);
    expect(screen.getByRole('button', { name: 'Drive it yourself' })).toBeTruthy();
    expect(pin().dataset.driving).toBeUndefined();
  });
});

describe('the business’s own photos in the place', () => {
  it.each(['showroom', 'drive'])('%s: they hang first, ours fill the places left, and from five on none is ours', async (look) => {
    await come(withWheel(3), look);
    const hung = () => place.runs.at(-1).told.photos.map((p) => p.src);
    expect(hung()).toHaveLength(10);
    expect(hung().slice(0, 3)).toEqual([0, 1, 2].map((n) => `/photos/${id(n)}`));
    for (const src of hung().slice(3)) expect(src).toMatch(/\/(gallery|showroom)\/gym\//);
    // One that does not come gives its place to ours.
    for (const { instead } of place.runs[0].told.photos) expect(instead).toMatch(/\/(gallery|showroom)\/gym\//);
    cleanup();
    await come(withWheel(6), look);
    for (const src of hung()) expect(src).toMatch(/^\/photos\/7777/);
  });

  it('a press on one opens it full size; on one of ours nothing; a drag is a look round and opens nothing', async () => {
    await come(withWheel(3), 'showroom');
    const { desk } = place.runs[0];
    const click = (x, to = x) => {
      press(pin(), 'pointerdown', x, 300);
      press(pin(), 'pointermove', to, 300);
      press(pin(), 'pointerup', to, 300);
    };
    place.under = 7;
    click(500);
    expect(screen.queryByRole('dialog')).toBeNull();
    place.under = 1;
    click(500, 560);
    expect(screen.queryByRole('dialog')).toBeNull();
    press(pin(), 'pointermove', 500, 300);
    expect(pin().style.cursor).toBe('pointer');
    click(500);
    expect(within(screen.getByRole('dialog')).getByRole('img', { name: `Photo ${id(1)}` })).toBeTruthy();
    expect(desk.photos.filter((p) => p !== null)).toHaveLength(3);
  });

  it('a button over the picture that is pressed opens no photo behind it', async () => {
    await come(withWheel(3), 'showroom');
    place.under = 1;
    const link = document.querySelector('.pg-opening a');
    press(link, 'pointerdown', 100, 300);
    press(link, 'pointerup', 100, 300);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it.each(['showroom', 'drive'])('%s: See our photos is there for the keyboard, and on a still page for everybody; never without photos of its own', async (look) => {
    await come(withWheel(3), look);
    expect(screen.getByRole('button', { name: 'See our photos' }).className).toContain('pg-keys');
    cleanup();
    less = true;
    render(view(withWheel(3), look));
    const button = screen.getByRole('button', { name: 'See our photos' });
    expect(button.className).not.toContain('pg-keys');
    fireEvent.click(button);
    expect(within(screen.getByRole('dialog')).getByRole('img', { name: `Photo ${id(0)}` })).toBeTruthy();
    cleanup();
    render(view(WHOLE, look));
    expect(screen.queryByRole('button', { name: 'See our photos' })).toBeNull();
  });
});

describe('looking round', () => {
  it('the mouse turns the head and leaves it straight again; a finger sideways pulls the place along', async () => {
    await come(WHOLE, 'showroom');
    const { desk } = place.runs[0];
    press(pin(), 'pointermove', 1000, 0);
    expect(desk.head).toEqual([1, 1]);
    press(pin(), 'pointerleave', 1000, 0);
    expect(desk.head).toEqual([0, 0]);
    press(pin(), 'pointerdown', 500, 300, { pointerType: 'touch' });
    press(pin(), 'pointermove', 400, 300, { pointerType: 'touch' });
    expect(desk.head[0]).toBeCloseTo(0.11, 5);
    press(pin(), 'pointerup', 400, 300, { pointerType: 'touch' });
    expect(desk.head).toEqual([0, 0]);
  });
});

describe('the name on the building', () => {
  it.each(['showroom', 'drive'])('%s: in the still picture, for the eye alone, whatever a business is called', (look) => {
    less = true;
    for (const name of ['Iron House', '<b>Bold</b> & Sons', 'W'.repeat(80), 'مركز اللياقة']) {
      render(view({ ...WHOLE, name }, look));
      // One in each of the two screens' pictures: a sign with something in front of it is not written over that.
      const signs = [...document.querySelectorAll('.pg-stage .pg-shot-name text')];
      expect(signs).toHaveLength(2);
      expect(document.querySelectorAll('.pg-close .pg-shot-name text')).toHaveLength(2);
      for (const sign of signs) {
        expect(sign.closest('[aria-hidden="true"]')).not.toBeNull();
        expect([...sign.children].map((line) => line.textContent).join(' ')).toBe(name);
        expect(sign.getAttribute('transform')).toMatch(/^matrix\((-?[\d.]+ ){5}-?[\d.]+\)$/);
      }
      cleanup();
    }
  });
});
