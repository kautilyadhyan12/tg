// How a moving design moves (ROADMAP Stage 2 item 29, Q13): nothing on the page may be lost to it. A piece waits out of
// sight only where the page can tell when it is reached, and only while it is still under the window.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { MotionProvider, ease, frameJudge, heldAt, useComingIn, useHeldScreen } from './websiteMotion';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('how far through a held first screen a visitor is', () => {
  const boxes = (tall, pin, tallTop, pinTop) => [
    { offsetHeight: tall, getBoundingClientRect: () => ({ top: tallTop }) },
    { offsetHeight: pin, getBoundingClientRect: () => ({ top: pinTop }) },
  ];

  it.each([
    ['at the top of the page', 4200, 700, 67, 67, 0],
    ['half way', 4200, 700, 67 - 1750, 67, 0.5],
    ['at its end', 4200, 700, 67 - 3500, 67, 1],
    ['past it, the held screen gone up with the page', 4200, 700, -5000, -1500, 1],
    ['with an offer still over it, not yet reached', 4200, 700, 200, 200, 0],
    ['on a page that holds nothing', 700, 700, -300, -300, 0],
  ])('%s', (_, tall, pin, tallTop, pinTop, want) => expect(heldAt(...boxes(tall, pin, tallTop, pinTop))).toBeCloseTo(want, 6));

  it('moves in and out gently, and never past either end', () => {
    expect([-1, 0, 0.5, 1, 2].map(ease)).toEqual([0, 0, 0.5, 1, 1]);
  });
});

describe('the held first screen follows the visitor', () => {
  /** A held screen of 700 in a tall box of 4,200, `scrolled` into it; frames are run by hand. */
  const held = () => {
    const at = { scrolled: 0, tall: 4200, painted: [], sized: null, frames: [] };
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function height() {
      return this.dataset.box === 'tall' ? at.tall : 700;
    });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function box() {
      return { top: this.dataset.box === 'tall' ? 67 - at.scrolled : 67 };
    });
    vi.stubGlobal('requestAnimationFrame', (go) => at.frames.push(go));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(tell) {
          at.sized = tell;
        }
        observe() {}
        disconnect() {}
      },
    );
    at.settle = () => {
      let now = 0;
      while (at.frames.length > 0 && now < 20000) at.frames.shift()((now += 16.7));
    };
    return at;
  };
  /** A page that moves (`useMotion`), which is told how long each frame took. */
  const frame = vi.fn();
  const Moving = ({ children }) => <MotionProvider value={{ on: true, frame }}>{children}</MotionProvider>;
  function Screen({ paint }) {
    const tall = useRef(null);
    useHeldScreen(tall, paint);
    return (
      <div ref={tall} data-box="tall">
        <div data-box="pin" />
      </div>
    );
  }

  it('scrolled before the page’s code came: it starts from the first picture, the one on the screen, and glides on', () => {
    const at = held();
    at.scrolled = 1750;
    render(<Screen paint={(p) => at.painted.push(p)} />, { wrapper: Moving });
    expect(at.painted).toEqual([0]);
    at.settle();
    expect(at.painted.at(-1)).toBeCloseTo(0.5, 6);
    // Never a cut: each step on is a small one.
    expect(Math.max(...at.painted.map((p, i) => (i === 0 ? 0 : p - at.painted[i - 1])))).toBeLessThan(0.06);
  });

  it('a window made smaller half way down: its place is worked out again at once, not at the next scroll', () => {
    const at = held();
    at.scrolled = 1750;
    render(<Screen paint={(p) => at.painted.push(p)} />, { wrapper: Moving });
    at.settle();
    at.tall = 3200;
    at.sized();
    at.settle();
    expect(at.painted.at(-1)).toBeCloseTo(0.7, 6);
  });

  it('on a page that does not move it draws nothing and asks for no frame, and one that stops moving is put back as the styles draw it', () => {
    const at = held();
    at.scrolled = 1750;
    const moves = { on: false, frame };
    const page = () => (
      <MotionProvider value={{ ...moves }}>
        <Screen paint={paint} />
      </MotionProvider>
    );
    const paint = (p) => at.painted.push(p);
    const { rerender } = render(page());
    document.dispatchEvent(new Event('scroll'));
    expect([at.painted, at.frames]).toEqual([[], []]);
    moves.on = true;
    rerender(page());
    at.settle();
    expect(at.painted.at(-1)).toBeCloseTo(0.5, 6);
    moves.on = false;
    rerender(page());
    expect(at.painted.at(-1)).toBe(0);
    document.dispatchEvent(new Event('scroll'));
    expect(at.frames).toEqual([]);
  });
});

describe('what comes in as it is reached', () => {
  /** Three pieces: one on the screen, two under it; `up` keeps the page, so a second drawing can be asked for. */
  function Page({ pieces = '.piece', name = 'one' }) {
    const root = useRef(null);
    useComingIn(root, pieces);
    return (
      <div ref={root}>
        {[100, 900, 2000].map((top) => (
          <p key={top} className={`piece ${name}`} data-top={top}>
            {`at ${top}`}
          </p>
        ))}
      </div>
    );
  }
  const place = () =>
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function box() {
      return { top: Number(this.dataset?.top ?? 0), bottom: 0, left: 0, right: 0, width: 0, height: 0 };
    });
  const rise = () => [100, 900, 2000].map((top) => screen.getByText(`at ${top}`).dataset.rise);
  const watched = () => {
    const seen = { tell: null, let: vi.fn() };
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(tell) {
          seen.tell = tell;
        }
        observe() {}
        unobserve() {}
        disconnect() {
          seen.let();
        }
      },
    );
    return seen;
  };

  it('what is on the screen already never waits; what is under it waits until it is reached', () => {
    place();
    const seen = watched();
    render(<Page />);
    expect(rise()).toEqual([undefined, 'wait', 'wait']);
    seen.tell([
      { isIntersecting: true, target: screen.getByText('at 900') },
      { isIntersecting: false, target: screen.getByText('at 2000') },
    ]);
    expect(rise()).toEqual([undefined, 'in', 'wait']);
  });

  it('with no way to tell when a piece is reached, nothing waits', () => {
    place();
    vi.stubGlobal('IntersectionObserver', undefined);
    render(<Page />);
    expect(rise()).toEqual([undefined, undefined, undefined]);
  });

  it('a still look has nothing that comes in, and a look changed to one puts back everything that waited', () => {
    place();
    const seen = watched();
    const { rerender } = render(<Page />);
    expect(rise()).toEqual([undefined, 'wait', 'wait']);
    rerender(<Page pieces={null} />);
    expect(rise()).toEqual([undefined, undefined, undefined]);
    expect(seen.let).toHaveBeenCalled();
  });

  it('a piece that has come in stays when the page is drawn again', () => {
    place();
    const seen = watched();
    const { rerender } = render(<Page />);
    seen.tell([{ isIntersecting: true, target: screen.getByText('at 900') }]);
    rerender(<Page name="two" />);
    expect(screen.getByText('at 900').className).toBe('piece two');
    expect(rise()).toEqual([undefined, 'in', 'wait']);
  });
});

describe('whether the first moments of movement stutter', () => {
  /** What the judge says of frames that take these times, over and over, and how many it read. */
  const said = (times, loaded = () => true) => {
    const judge = frameJudge(loaded);
    for (let i = 0; i < 400; i += 1) {
      const word = judge(times[i % times.length]);
      if (word !== null) return word;
    }
    return null;
  };
  /** Frames as a browser times them on a 60-a-second screen: whole steps of 16.7 ms, `each` of a hundred taking two. */
  const of100 = (late) => Array.from({ length: 100 }, (_, i) => (Math.floor(((i + 1) * late) / 100) > Math.floor((i * late) / 100) ? 33.4 : 16.7));

  // The speeds measured for Q14's advice on a phone's screen with the processor slowed six times (`handoff/2026-12-22-q14-advice.md`).
  it.each([
    ['Comic, 54 a second', 11, 'smooth'],
    ['Flyover, 58', 4, 'smooth'],
    ['Pull-back, 54', 11, 'smooth'],
    ['3D gallery, 51', 18, 'smooth'],
    ['Liquid, 41', 46, 'slow'],
    ['Paper cutouts, 39', 54, 'slow'],
    ['X-ray, 38', 58, 'slow'],
  ])('%s', (_, late, want) => expect(said(of100(late))).toBe(want));

  it.each([
    ['Dots, 27 a second', [37], 'slow'],
    ['a phone saving its battery, 30', [33.3], 'slow'],
    ['a very slow phone, 5', [200], 'slow'],
    ['a fast screen, 120', [8.3], 'smooth'],
    ['a screen of 50 a second', [20], 'smooth'],
    ['one long pause while a photo is unpacked, then smooth', [16.7, 16.7, 16.7, 16.7, 900, ...Array(60).fill(16.7)], 'smooth'],
    ['a pause every few frames', [16.7, 16.7, 16.7, 100], 'slow'],
    ['the first frames, while the movement starts, are not counted', [400, 400, 400, ...Array(397).fill(16.7)], 'smooth'],
  ])('%s: %s', (_, times, want) => expect(said(times)).toBe(want));

  it('while the page is still loading a stutter is forgiven once: smooth after it, it moves; still stuttering, it is slow', () => {
    const loading = () => false;
    expect(said([...Array(30).fill(50), ...Array(370).fill(16.7)], loading)).toBe('smooth');
    expect(said([50], loading)).toBe('slow');
    expect(said([...Array(30).fill(50), ...Array(370).fill(16.7)])).toBe('slow');
  });
});
