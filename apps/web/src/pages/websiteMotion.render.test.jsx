// How a moving design moves (ROADMAP Stage 2 item 29, Q13): nothing on the page may be lost to it. A piece waits out of
// sight only where the page can tell when it is reached, and only while it is still under the window.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { ease, heldAt, useComingIn } from './websiteMotion';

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
