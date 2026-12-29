// What says there is more further down (33d-i): the strip under the menu's list, and the line at the plan box's foot.
// jsdom lays nothing out, so each box is given its sizes here; the real ones were walked in Chrome.
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import RailMore from './RailMore';
import PlansBelow from './PlansBelow';
import { roomBelow } from './fitWindow';

let measures = [];
beforeEach(() => {
  measures = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(run) {
        measures.push(run);
      }
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const measure = () => act(() => measures.forEach((run) => run()));
const at = (el, top, bottom) => {
  el.getBoundingClientRect = () => ({ top, bottom });
};
const sizes = (el, all) => {
  for (const [name, value] of Object.entries(all)) Object.defineProperty(el, name, { configurable: true, get: () => value });
};

const PARTS = ['Today', 'People', 'Money', 'Community', 'Manage'];
function Menu({ onShown }) {
  const rail = useRef(null);
  const list = useRef(null);
  const foot = useRef(null);
  return (
    <aside ref={rail} data-testid="rail">
      <div ref={list} data-testid="list">
        {PARTS.map((name) => (
          <div key={name} data-part={name} />
        ))}
      </div>
      <div ref={foot}>
        <RailMore railRef={rail} listRef={list} footRef={foot} pages="all" onShown={onShown} />
      </div>
    </aside>
  );
}

/** The menu's list, 400 px of it in sight and `whole` px long, moved down by `down`. Each part is 150 px. */
function lay(whole, down) {
  const list = screen.getByTestId('list');
  sizes(list, { scrollHeight: whole, clientHeight: 400 });
  Object.defineProperty(list, 'scrollTop', { configurable: true, writable: true, value: down });
  at(list, 100, 500);
  [...list.children].forEach((part, i) => at(part, 100 + i * 150 - down, 250 + i * 150 - down));
  list.scrollTo = vi.fn();
  measure();
  return list;
}

describe('the strip under the menu’s list', () => {
  it('names the parts further down, and a press moves the list on', () => {
    const shown = vi.fn();
    render(<Menu onShown={shown} />);
    const list = lay(750, 0);
    expect(screen.getByTestId('rail-more').textContent).toContain('Money, Community, Manage');
    // Its room came out of the list's, so the lit page is brought back into sight.
    expect(shown).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('rail-more'));
    // 10 px short of the end: it goes to the end.
    expect(list.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 350 }));
  });

  it('with four parts further down it names two and says there are more, and the collapsed menu’s label has them all', () => {
    render(<Menu onShown={() => {}} />);
    const list = lay(900, 0);
    [...list.children].forEach((part, i) => at(part, 100 + i * 300, 400 + i * 300));
    measure();
    const strip = screen.getByTestId('rail-more');
    expect(strip.querySelector('.c-rail-more-names').textContent).toBe('People, Money and more');
    expect(strip.dataset.tip).toBe('People, Money, Community, Manage');
  });

  it('in a longer menu a press keeps 60 px of what was in sight, so no line is passed over', () => {
    render(<Menu onShown={() => {}} />);
    const list = lay(1100, 0);
    fireEvent.click(screen.getByTestId('rail-more'));
    expect(list.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 340 }));
  });

  it('with one part’s last lines left, says More in it', () => {
    render(<Menu onShown={() => {}} />);
    lay(750, 300);
    expect(screen.getByTestId('rail-more').textContent).toContain('More in Manage');
  });

  it('at the end it is gone, and its room stays empty with nothing to press, so a second press never lands on a page', () => {
    render(<Menu onShown={() => {}} />);
    const list = lay(750, 350);
    expect(screen.queryByTestId('rail-more')).toBeNull();
    const room = screen.getByTestId('rail-more-end');
    expect(room.textContent).toBe('');
    expect(room.closest('button, a')).toBeNull();
    fireEvent.click(room);
    expect(list.scrollTo).not.toHaveBeenCalled();
    // Scrolled up again, it is back.
    lay(750, 0);
    expect(screen.getByTestId('rail-more').textContent).toContain('Money, Community, Manage');
  });

  it('is not there where the whole menu fits, and never keeps itself there by its own height', () => {
    render(<Menu onShown={() => {}} />);
    lay(750, 0);
    // The strip itself takes 30 px: a list 20 px too long with it fits without it.
    sizes(screen.getByTestId('rail-more'), { offsetHeight: 30 });
    lay(420, 0);
    expect(screen.queryByTestId('rail-more')).toBeNull();
  });
});

function PlanBox({ sizes: count }) {
  const box = useRef(null);
  return (
    <div ref={box} data-testid="box">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="c-plan-row" />
      ))}
      <div className="c-plan-gate-foot">
        <PlansBelow boxRef={box} sizes={count} />
      </div>
    </div>
  );
}

describe('the plan box’s foot', () => {
  const lastRow = (bottom) => {
    const rows = screen.getByTestId('box').querySelectorAll('.c-plan-row');
    at(rows[rows.length - 1], bottom - 50, bottom);
    at(screen.getByTestId('box').querySelector('.c-plan-gate-foot'), 600, 660);
    measure();
  };

  it('says More plans below while a size is under the foot, in words and not a button, and stops at the last one', () => {
    render(<PlanBox sizes={8} />);
    lastRow(900);
    expect(screen.getByTestId('plans-below').textContent).toBe('More plans below');
    expect(screen.getByTestId('plans-below').closest('button')).toBeNull();
    lastRow(600);
    expect(screen.queryByTestId('plans-below')).toBeNull();
  });

  it('says nothing before the sizes have loaded', () => {
    render(<PlanBox sizes={0} />);
    measure();
    expect(screen.queryByTestId('plans-below')).toBeNull();
  });
});

describe('the list beside Settings’ form is as tall as the window below it', () => {
  it.each([
    ['opened, 179 px down a 609 px window', 179, 609, 406],
    ['the page scrolled, the list held 24 px from the top', 24, 609, 561],
    ['its top already past the window’s', -40, 609, 585],
    ['a window with almost no room keeps a list that can be used', 500, 609, 200],
  ])('%s', (_what, top, height, tall) => {
    expect(roomBelow(top, height)).toBe(tall);
  });
});
