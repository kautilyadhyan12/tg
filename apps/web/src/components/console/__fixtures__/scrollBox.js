import { fireEvent } from '@testing-library/react';
import { vi } from 'vitest';

/** The agreement box's scrolling, which jsdom does not lay out: the box (`.c-ask`) holds 2000 px of words in 600, so a
 *  document is read only once `scrollTo` moves it to its end (1400). Without this every height is 0 and every document
 *  counts as read the moment it opens. `restore()` puts the browser's own back. */
export function mockScrollBox() {
  let top = 0;
  const ask = (el) => el.classList?.contains('c-ask') === true;
  const spies = [
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function height() {
      return ask(this) ? 2000 : 0;
    }),
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function height() {
      return ask(this) ? 600 : 0;
    }),
    vi.spyOn(Element.prototype, 'scrollTop', 'get').mockImplementation(function at() {
      return ask(this) ? top : 0;
    }),
    vi.spyOn(Element.prototype, 'scrollTop', 'set').mockImplementation(function to(value) {
      if (ask(this)) top = value;
    }),
  ];
  return {
    /** Scrolls the open box to `at` px and tells it. */
    scrollTo(at) {
      top = at;
      fireEvent.scroll(document.querySelector('.c-ask'));
    },
    top: () => top,
    restore() {
      for (const spy of spies) spy.mockRestore();
    },
  };
}
