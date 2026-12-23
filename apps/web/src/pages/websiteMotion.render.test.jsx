// How a moving design moves (ROADMAP Stage 2 item 29, Q13): nothing on the page may be lost to it. A piece waits out of
// sight only where the page can tell when it is reached, and only while it is still under the window.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { ease, heldAt, useComingIn, useHeldScreen } from './websiteMotion';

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
    render(<Screen paint={(p) => at.painted.push(p)} />);
    expect(at.painted).toEqual([0]);
    at.settle();
    expect(at.painted.at(-1)).toBeCloseTo(0.5, 6);
    // Never a cut: each step on is a small one.
    expect(Math.max(...at.painted.map((p, i) => (i === 0 ? 0 : p - at.painted[i - 1])))).toBeLessThan(0.06);
  });

  it('a window made smaller half way down: its place is worked out again at once, not at the next scroll', () => {
    const at = held();
    at.scrolled = 1750;
    render(<Screen paint={(p) => at.painted.push(p)} />);
    at.settle();
    at.tall = 3200;
    at.sized();
    at.settle();
    expect(at.painted.at(-1)).toBeCloseTo(0.7, 6);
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
