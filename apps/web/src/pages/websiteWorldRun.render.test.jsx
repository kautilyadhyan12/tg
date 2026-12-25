// What runs a 3D place on the page (`websiteWorldRun.js`; ROADMAP Stage 2 item 29, Q13-d): which box it is drawn in, when it draws and when it
// rests, and what happens where it cannot be drawn. The drawing itself is a stand-in: this test's browser has no graphics.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { worldDesk } from './websiteWorldDesk';
import { runWorld } from './websiteWorldRun';

const world = vi.hoisted(() => ({ drawn: [], stopped: 0, asked: null, start: null }));
vi.mock('./websiteWorldDraw', () => ({
  startWorld: (canvas, asked) => {
    world.asked = asked;
    return world.start(canvas);
  },
}));

let frames = [];
let sent = [];
const next = (ms = 16) => {
  const now = frames;
  frames = [];
  world.clock += ms;
  for (const one of now) one(world.clock);
};
/** Runs until nothing asks for another frame; how many there were. */
const settle = (most = 2000) => {
  let n = 0;
  while (frames.length > 0 && n < most) {
    next();
    n += 1;
  }
  return n;
};
const seen = { first: [0, 700], band: [900, 1200], close: [2000, 2400] };
/** What tells the page that a box has come into sight, or left it. */
let sight;
let desk;
let told;
const start = async (over = {}) => {
  told = { ready: vi.fn(), frame: vi.fn(), failed: vi.fn() };
  const style = { first: (at) => ({ of: 'first', ...at }), band: (at) => ({ of: 'band', ...at }), close: (at) => ({ of: 'close', ...at }), ...over.style };
  const stop = runWorld(desk, { files: { world: '/place.world', light: '/light.webp' }, photos: over.photos ?? [], name: 'Iron House', colours: {}, makes: () => style, isWide: (w) => w > 700, ...told });
  await vi.waitFor(() => expect(told.ready.mock.calls.length + told.failed.mock.calls.length).toBe(1));
  return stop;
};

beforeEach(() => {
  frames = [];
  sent = [];
  Object.assign(world, { drawn: [], stopped: 0, asked: null, clock: 0, start: () => ({ head: {}, draw: (view) => world.drawn.push(view), photoAt: (x, y) => [x, y], stop: () => (world.stopped += 1) }) });
  vi.stubGlobal('requestAnimationFrame', (one) => frames.push(one));
  vi.stubGlobal('cancelAnimationFrame', () => (frames = []));
  vi.stubGlobal('fetch', (src) => (sent.push(src), Promise.resolve({ ok: true, arrayBuffer: () => new ArrayBuffer(8) })));
  vi.stubGlobal('DecompressionStream', class {});
  vi.stubGlobal(
    'Image',
    class {
      decode() {
        sent.push(`${this.src} ${this.crossOrigin}`);
        Object.assign(this, { naturalWidth: 700, naturalHeight: 500 });
        return this.src.includes('gone') ? Promise.reject(new Error('gone')) : Promise.resolve();
      }
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: () => {} });
  sight = { of: new Set(), tell: () => {} };
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(tell) {
        sight.tell = tell;
      }
      observe(el) {
        sight.of.add(el);
      }
      unobserve(el) {
        sight.of.delete(el);
      }
    },
  );
  desk = worldDesk();
  Object.assign(seen, { first: [0, 700], band: [900, 1200], close: [2000, 2400] });
  for (const name of Object.keys(seen)) {
    const el = document.body.appendChild(document.createElement('div'));
    el.getBoundingClientRect = () => ({ top: seen[name][0], bottom: seen[name][1], left: 0, right: 1000, width: 1000, height: seen[name][1] - seen[name][0] });
    desk.box(name)(el);
  }
});
afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const box = (name) => desk.boxes.get(name);
const canvases = () => [...desk.boxes].filter(([, el]) => el.querySelector('canvas') !== null).map(([name]) => name);

describe('a 3D place on the page', () => {
  it('is drawn in the first screen, told once, and rests: a page nobody touches asks for no frames', async () => {
    await start();
    expect(canvases()).toEqual(['first']);
    expect(box('first').dataset.live).toBe('');
    settle();
    expect(frames).toEqual([]);
    expect(told.ready).toHaveBeenCalledTimes(1);
    const n = world.drawn.length;
    desk.wake();
    settle();
    expect(world.drawn.length).toBeGreaterThan(n);
    expect(frames).toEqual([]);
  });

  it('goes to the box that is in sight, and one it leaves in sight keeps its last picture', async () => {
    await start();
    settle();
    Object.assign(seen, { first: [-500, 200], band: [250, 550] });
    desk.tell('band', 0.2);
    settle();
    expect(world.drawn.at(-1)).toMatchObject({ of: 'band' });
    expect(world.drawn.at(-1).sp).toBeCloseTo(0.2, 2);
    // The live one is in the band; what is left in the first screen is a picture of it.
    expect(canvases()).toEqual(['first', 'band']);
    expect(box('first').dataset.live).toBe('');
    // Out of sight, it is the still picture again.
    Object.assign(seen, { first: [-1500, -800], band: [-900, -600], close: [100, 500] });
    desk.tell('close', 0.6);
    settle();
    expect(canvases()).toContain('close');
    expect(box('band').dataset.live).toBeUndefined();
    // And back up: the page is at the end of the first screen all the way there, so it tells of nothing. Its coming into sight does.
    Object.assign(seen, { first: [-500, 200], band: [700, 1000], close: [2000, 2400] });
    expect(sight.of).toEqual(new Set(desk.boxes.values()));
    sight.tell([]);
    settle();
    expect(world.drawn.at(-1).of).toBe('first');
    expect(box('first').querySelectorAll('canvas')).toHaveLength(1);
  });

  it('a box that is taken off the page is watched no more', () => {
    const el = box('band');
    desk.box('band')(null);
    expect(sight.of.has(el)).toBe(false);
    expect(sight.of.size).toBe(2);
  });

  it('between its boxes it draws nothing', async () => {
    await start();
    settle();
    Object.assign(seen, { first: [-1500, -800], band: [-900, -600], close: [2000, 2400] });
    const n = world.drawn.length;
    desk.wake();
    settle();
    expect(world.drawn.length).toBe(n);
    expect(frames).toEqual([]);
  });

  it('a visitor who scrolled before it came sees it glide from the still picture, and then it is where they are', async () => {
    desk.tell('first', 0.5);
    await start();
    expect(world.drawn[0].p).toBe(0);
    settle();
    expect(world.drawn.at(-1).p).toBeCloseTo(0.5, 5);
    desk.tell('first', 0.7);
    next();
    expect(world.drawn.at(-1).p).toBe(0.7);
  });

  it('the head turns a little behind the mouse, and is where it is at rest', async () => {
    await start();
    settle();
    desk.look(1, -1);
    desk.wake();
    next();
    expect(world.drawn.at(-1).head[0]).toBeGreaterThan(0);
    expect(world.drawn.at(-1).head[0]).toBeLessThan(0.5);
    settle();
    expect(world.drawn.at(-1).head[0]).toBeCloseTo(1, 2);
    expect(world.drawn.at(-1).head[1]).toBeCloseTo(-1, 2);
  });

  it('while people train in it the frames go on and are timed, but never the wait before the first of them', async () => {
    let left = 100;
    await start({ style: { step: () => (left -= 1) > 0 } });
    next(5000);
    expect(told.frame).not.toHaveBeenCalled();
    settle();
    expect(told.frame).toHaveBeenCalledTimes(99);
    expect(told.frame.mock.calls.every(([ms]) => ms === 16)).toBe(true);
    expect(frames).toEqual([]);
  });

  it('knows which photo is under a point, by how far across and down the picture it is', async () => {
    await start();
    vi.spyOn(box('first').querySelector('canvas'), 'getBoundingClientRect').mockReturnValue({ left: 100, top: 50, width: 800, height: 400 });
    expect(desk.run.photoAt(500, 250)).toEqual([0.5, 0.5]);
    expect(desk.run.photoAt(50, 250)).toBeNull();
    expect(desk.run.photoAt(500, 500)).toBeNull();
  });

  it('a photo that does not come gives its place to ours, and every picture may be read by the graphics', async () => {
    await start({ photos: [{ src: '/photos/gone', instead: '/ours/1.webp' }, { src: '/photos/a', instead: '/ours/2.webp' }] });
    expect(world.asked.photos.map((one) => one.src)).toEqual(['/ours/1.webp', '/photos/a']);
    for (const one of sent.filter((what) => what.includes(' '))) expect(one).toMatch(/ use-credentials$/);
  });
});

describe('where it cannot be drawn, the page says so once and every still picture stands', () => {
  it.each([
    ['no such graphics in this browser', () => (world.start = () => null)],
    ['graphics that fail', () => (world.start = () => Promise.reject(new Error('no')))],
    ['a file that does not come', () => vi.stubGlobal('fetch', () => Promise.resolve({ ok: false, status: 404 }))],
    ['no line', () => vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))],
    ['a browser too old to open the file', () => vi.stubGlobal('DecompressionStream', undefined)],
  ])('%s', async (_, breaks) => {
    breaks();
    await start();
    expect(told.failed).toHaveBeenCalledTimes(1);
    expect(told.ready).not.toHaveBeenCalled();
    expect(canvases()).toEqual([]);
    expect([...desk.boxes.values()].some((el) => el.dataset.live !== undefined)).toBe(false);
    expect(desk.run).toBeNull();
  });

  it('the phone takes its graphics back in the middle: the still pictures again, and nothing runs on', async () => {
    await start();
    const lost = new Event('webglcontextlost', { cancelable: true });
    box('first').querySelector('canvas').dispatchEvent(lost);
    expect(lost.defaultPrevented).toBe(true);
    expect(told.failed).toHaveBeenCalledTimes(1);
    expect(canvases()).toEqual([]);
    expect(frames).toEqual([]);
    desk.wake();
    desk.tell('first', 0.4);
    expect(frames).toEqual([]);
  });

  it('stopped while it is still coming, it never takes the page, and gives its graphics back', async () => {
    let came;
    world.start = () => new Promise((done) => (came = done));
    told = { ready: vi.fn(), frame: vi.fn(), failed: vi.fn() };
    const stop = runWorld(desk, { files: { world: '/w', light: '/l' }, photos: [], name: '', colours: {}, makes: () => ({}), isWide: () => true, ...told });
    await vi.waitFor(() => expect(came).toBeTypeOf('function'));
    stop();
    const end = vi.fn();
    came({ head: {}, draw: () => {}, stop: end });
    await vi.waitFor(() => expect(end).toHaveBeenCalledTimes(1));
    expect(told.ready).not.toHaveBeenCalled();
    expect(told.failed).not.toHaveBeenCalled();
    expect(canvases()).toEqual([]);
  });
});
