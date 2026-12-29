import { describe, expect, it } from 'vitest';
import { namesBelow, railScroller, scrollToShow, stripNames } from './railScroll';

const rect = (top, bottom) => ({ getBoundingClientRect: () => ({ top, bottom }) });

describe('the lit page is on screen in the menu', () => {
  it('a line under the bottom of the list (Settings, opened from Overview at 1366×768): the list scrolls down to it', () => {
    const box = { ...rect(90, 593), scrollTop: 0 };
    scrollToShow(box, rect(1073, 1117));
    expect(box.scrollTop).toBe(1117 - 593 + 8);
  });

  it('a line above the top: the list scrolls up to it', () => {
    const box = { ...rect(90, 593), scrollTop: 524 };
    scrollToShow(box, rect(40, 84));
    expect(box.scrollTop).toBe(524 - (90 - 40 + 8));
  });

  it('a line already in view (pressed in the menu itself): the list keeps its place', () => {
    const box = { ...rect(90, 593), scrollTop: 524 };
    scrollToShow(box, rect(300, 344));
    expect(box.scrollTop).toBe(524);
  });

  it('a line under the foot pinned over a short window’s menu: it scrolls clear of the foot', () => {
    const box = { ...rect(0, 390), scrollTop: 0 };
    scrollToShow(box, rect(300, 344), 8, 117);
    expect(box.scrollTop).toBe(344 - (390 - 117) + 8);
    scrollToShow(box, rect(200, 244), 8, 117);
    expect(box.scrollTop).toBe(344 - (390 - 117) + 8);
  });

  it('no lit line (Your organisations): nothing moves', () => {
    const box = { ...rect(90, 593), scrollTop: 10 };
    scrollToShow(box, null);
    expect(box.scrollTop).toBe(10);
  });

  it('the list scrolls when it is taller than its window, the whole menu otherwise', () => {
    const rail = { scrollHeight: 900, clientHeight: 500 };
    expect(railScroller(rail, { scrollHeight: 1117, clientHeight: 503 })).not.toBe(rail);
    expect(railScroller(rail, { scrollHeight: 1117, clientHeight: 1117 })).toBe(rail);
  });

  it('what is further down is named in the menu’s order, a part cut by the edge included', () => {
    const parts = [['Today', 200], ['People', 330], ['Money', 500], ['Community', 660], ['Manage', 700]].map(([name, bottom]) => ({ name, bottom }));
    expect(namesBelow(parts, 470)).toBe('Money, Community, Manage');
    expect(namesBelow(parts, 330)).toBe('Money, Community, Manage');
    expect(namesBelow(parts, 660)).toBe('More in Manage');
    expect(namesBelow(parts, 700)).toBe('More below');
  });

  it('the strip never cuts a name: three whole, or the first two and more', () => {
    expect(stripNames('Money, Community, Manage')).toBe('Money, Community, Manage');
    expect(stripNames('People, Money, Community, Manage')).toBe('People, Money and more');
    expect(stripNames('Today, People, Money, Community, Manage')).toBe('Today, People and more');
    expect(stripNames('More in Community')).toBe('More in Community');
  });
});
