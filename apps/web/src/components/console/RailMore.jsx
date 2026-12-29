import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { namesBelow, railScroller } from './railScroll';

/** Under the menu's list while the list is longer than its window (33d-i): the names of the parts further down, and a
 *  press goes to them. At the end the same strip goes back to the top, so it never leaves from under the finger and a
 *  second press never lands on a page. The keyboard needs neither: moving from line to line brings each one into view.
 *  `pages` names the lines the list has now, so it is measured again when they change. The strip takes its room from the
 *  list when it comes, so the lit page is brought back into view then (`onShown`). */
export default function RailMore({ railRef, listRef, footRef, pages, onShown }) {
  const strip = useRef(null);
  const [shown, setShown] = useState(null);

  useEffect(() => {
    const rail = railRef.current;
    const list = listRef.current;
    if (rail === null || list === null || typeof ResizeObserver === 'undefined') return undefined;
    const measure = () => {
      const box = railScroller(rail, list);
      const room = strip.current?.offsetHeight ?? 0;
      // Measured as if the strip were not there, so it does not call for itself.
      if (box.scrollHeight - box.clientHeight - room <= 1) {
        setShown(null);
        return;
      }
      if (box.scrollHeight - box.scrollTop - box.clientHeight <= 4) {
        setShown('');
        return;
      }
      const edge = box === rail ? (footRef.current?.getBoundingClientRect().top ?? 0) : list.getBoundingClientRect().bottom;
      setShown(
        namesBelow(
          [...list.querySelectorAll('[data-part]')].map((el) => ({ name: el.dataset.part, bottom: el.getBoundingClientRect().bottom })),
          edge,
        ),
      );
    };
    const sizes = new ResizeObserver(measure);
    for (const el of [rail, list, ...list.children]) sizes.observe(el);
    rail.addEventListener('scroll', measure, { passive: true });
    list.addEventListener('scroll', measure, { passive: true });
    return () => {
      sizes.disconnect();
      rail.removeEventListener('scroll', measure);
      list.removeEventListener('scroll', measure);
    };
  }, [railRef, listRef, footRef, pages]);

  const there = shown !== null;
  useEffect(() => {
    if (there) onShown();
  }, [there, onShown]);

  if (shown === null) return null;
  const atEnd = shown === '';
  const press = () => {
    const box = railScroller(railRef.current, listRef.current);
    if (box === null) return;
    const seen = box === railRef.current ? box.clientHeight - (footRef.current?.offsetHeight ?? 0) : box.clientHeight;
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
    const end = box.scrollHeight - box.clientHeight;
    const next = box.scrollTop + Math.max(80, seen - 60);
    // Under 60 px short of the end it goes to the end: the last lines never need a press of their own.
    box.scrollTo({ top: atEnd ? 0 : end - next <= 60 ? end : next, behavior: calm ? 'auto' : 'smooth' });
  };
  return (
    <button ref={strip} type="button" className="c-rail-more" tabIndex={-1} aria-hidden="true" onClick={press} data-testid="rail-more">
      {/* The names need the menu's whole width: a tablet's slim strip says More. */}
      <span className={atEnd ? 'c-ell' : 'c-ell c-rail-more-names'}>{atEnd ? 'Back to top' : shown}</span>
      {atEnd ? null : <span className="c-rail-more-short">More</span>}
      {atEnd ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
    </button>
  );
}
