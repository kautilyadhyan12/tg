// The dots a device's own graphics draw (`runDots`; ROADMAP Stage 2 item 29, Q13-b and Q13-c): drawn only while they are in sight, and
// the still dots there whenever the graphics are not, from the start or taken back in the middle of a visit.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runDots } from './websiteGraphics';

let frames;
let sight;
const run = (n = 5) => {
  for (let i = 0; i < n && frames.length > 0; i += 1) {
    const now = frames;
    frames = [];
    for (const one of now) one(1000 + i * 40);
  }
};
beforeEach(() => {
  frames = [];
  vi.stubGlobal('requestAnimationFrame', (one) => frames.push(one));
  vi.stubGlobal('cancelAnimationFrame', () => (frames = []));
  vi.stubGlobal('IntersectionObserver', class {
    constructor(told) {
      sight = (isIntersecting) => told([{ isIntersecting }]);
    }
    observe() {}
    disconnect() {}
  });
  vi.stubGlobal('ResizeObserver', class {
    constructor(told) {
      this.told = told;
    }
    observe() {
      this.told();
    }
    disconnect() {}
  });
  vi.stubGlobal('Image', class {
    decode() {
      return Promise.resolve();
    }
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: () => {}, getImageData: () => ({ data: new Uint8ClampedArray(16) }) });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A device's graphics that draw nothing and count each drawing; `links` false where it has none to give. */
const graphics = (links = true) => {
  const calls = { drawn: 0 };
  const gl = new Proxy({}, { get: (_, name) => (name === 'drawArrays' ? () => (calls.drawn += 1) : name === 'getProgramParameter' ? () => links : typeof name === 'string' && name === name.toUpperCase() ? 1 : () => ({ loseContext: () => {} })) });
  return { gl, calls };
};
const begin = async (links) => {
  const { gl, calls } = graphics(links);
  const box = document.createElement('div');
  Object.defineProperties(box, { clientWidth: { value: 300 }, clientHeight: { value: 200 } });
  const canvas = document.createElement('canvas');
  canvas.getContext = () => gl;
  box.append(canvas);
  const going = runDots(box, canvas, () => ['wide', '/dots.webp'], {
    vertex: '',
    fragment: '',
    numbers: [],
    parts: [['at', 2]],
    grids: { wide: { w: 2, h: 2 } },
    lay: () => new Float32Array([1, 1, 2, 2]),
    frame: () => true,
  });
  await new Promise((done) => setTimeout(done));
  return { box, canvas, going, calls };
};

describe('the dots a device’s graphics draw', () => {
  it('are drawn in sight, and not once more out of it', async () => {
    const { box, calls } = await begin();
    run();
    expect(calls.drawn).toBe(0);
    sight(true);
    run();
    expect(calls.drawn).toBeGreaterThan(2);
    expect(box.dataset.flows).toBe('yes');
    sight(false);
    run(1);
    const was = calls.drawn;
    run();
    expect([calls.drawn, frames.length]).toEqual([was, 0]);
    sight(true);
    run();
    expect(calls.drawn).toBeGreaterThan(was);
  });

  it('taken back in the middle of a visit: the still dots are back, with nothing over them, and nothing is drawn again', async () => {
    const { box, canvas, calls } = await begin();
    sight(true);
    run();
    expect(canvas.style.visibility).toBe('');
    canvas.dispatchEvent(new Event('webglcontextlost'));
    // A browser paints a canvas whose graphics are gone white, with a small sad face.
    expect(canvas.style.visibility).toBe('hidden');
    expect(box.dataset.flows).toBeUndefined();
    const was = calls.drawn;
    sight(true);
    run();
    expect([calls.drawn, frames.length]).toEqual([was, 0]);
  });

  it('never there: nothing is started, and nothing lies over the still dots', async () => {
    const { box, canvas, going } = await begin(false);
    expect(going).toBeNull();
    expect(canvas.style.visibility).toBe('hidden');
    expect(box.dataset.flows).toBeUndefined();
  });
});
