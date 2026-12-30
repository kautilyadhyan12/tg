// WHAT OPENS IS CLEAR OF WHAT IS PINNED OVER IT (33c): a panel's foot, a form's Save bar, a phone's tabs. The test browser
// gives every box a size of nothing, so each box here is given the size it has on a screen.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bringInSight, inSight, roomAround } from './floating';

const HEIGHT = 609;
let boxes;

/** A box from `top` to `bottom`, over the whole width, in `parent`. */
function box(name, top, bottom, style = {}, parent = document.body) {
  const el = document.createElement('div');
  el.dataset.name = name;
  Object.assign(el.style, style);
  el.getBoundingClientRect = () => ({ top, bottom, left: 0, right: 400, width: 400, height: bottom - top });
  parent.appendChild(el);
  boxes.push(el);
  return el;
}

beforeEach(() => {
  boxes = [];
  vi.stubGlobal('innerHeight', HEIGHT);
  vi.stubGlobal('innerWidth', 1366);
  // The one drawn last is on top, but for the boxes that are not pinned, which are under those that are.
  document.elementFromPoint = (_x, y) => {
    const here = boxes.filter((el) => {
      const at = el.getBoundingClientRect();
      return y >= at.top && y < at.bottom;
    });
    return here.findLast((el) => el.style.position !== '') ?? here.at(-1) ?? document.body;
  };
});
afterEach(() => {
  document.body.replaceChildren();
  delete document.elementFromPoint;
  vi.unstubAllGlobals();
});

describe('the part of the window a field can be seen in', () => {
  it('is the whole window where nothing is pinned', () => {
    const field = box('field', 200, 248);
    expect(inSight(field)).toEqual({ top: 0, bottom: HEIGHT, pinnedTop: 0, pinnedBottom: 0 });
    expect(roomAround(field)).toEqual({ over: 184, under: 345 });
  });

  it.each([
    ['a Save bar', [['save', 528, HEIGHT, 'sticky']], { top: 0, bottom: 528, pinnedTop: 0, pinnedBottom: 81 }],
    ['a Save bar over a phone\'s tabs', [['tabs', 540, HEIGHT, 'fixed'], ['save', 470, 540, 'sticky']], { top: 0, bottom: 470, pinnedTop: 0, pinnedBottom: 139 }],
    ['the bar along the top', [['bar', 0, 68, 'sticky']], { top: 68, bottom: HEIGHT, pinnedTop: 68, pinnedBottom: 0 }],
  ])('ends at %s', (_what, bars, seen) => {
    const field = box('field', 200, 248);
    for (const [name, top, bottom, position] of bars) box(name, top, bottom, { position });
    expect(inSight(field)).toEqual(seen);
  });

  it('is inside a box that scrolls by itself, and a pinned bar the field is in covers nothing of it', () => {
    const panel = box('panel', 100, 500, { overflowY: 'auto', position: 'fixed' });
    const field = box('field', 200, 248, {}, panel);
    expect(inSight(field)).toEqual({ top: 100, bottom: 500, pinnedTop: 0, pinnedBottom: 0 });
  });
});

describe('what has just opened comes into sight', () => {
  const open = (top, bottom) => {
    const el = box('calendar', top, bottom);
    el.scrollIntoView = vi.fn();
    return el;
  };

  it('a form whose own buttons are pinned inside it is not taken for one behind a bar', () => {
    const form = box('form', 300, HEIGHT);
    box('foot', 540, HEIGHT, { position: 'sticky' }, form);
    expect(inSight(form)).toMatchObject({ bottom: HEIGHT, pinnedBottom: 0 });
  });

  it('a calendar behind the Save bar is moved clear of it', () => {
    const calendar = open(260, 600);
    box('save', 528, HEIGHT, { position: 'sticky' });
    bringInSight(calendar);
    expect(calendar.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
    expect(calendar.style.scrollMarginBottom).toBe('89px');
    expect(calendar.style.scrollMarginTop).toBe('8px');
  });

  it('one already whole in sight is left where it is', () => {
    const calendar = open(180, 520);
    box('save', 528, HEIGHT, { position: 'sticky' });
    bringInSight(calendar);
    expect(calendar.scrollIntoView).not.toHaveBeenCalled();
  });
});
