import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { namesBelow, railScroller, stripNames } from './railScroll';

/** Under the menu's list while the list is longer than its window (33d-i): the names of the parts further down, and a
 *  press goes to them. At the end the strip is gone (Kd, 33d-i's click-through) and its room stays empty, so the list
 *  does not move and a second press lands on no page. The keyboard needs neither: Tab brings each line into view.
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
  if (shown === '') return <div ref={strip} className="c-rail-more c-rail-more-end" aria-hidden="true" data-testid="rail-more-end" />;
  const press = () => {
    const box = railScroller(railRef.current, listRef.current);
    if (box === null) return;
    const seen = box === railRef.current ? box.clientHeight - (footRef.current?.offsetHeight ?? 0) : box.clientHeight;
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
    const end = box.scrollHeight - box.clientHeight;
    const next = box.scrollTop + Math.max(80, seen - 60);
    // Under 60 px short of the end it goes to the end: the last lines never need a press of their own.
    box.scrollTo({ top: end - next <= 60 ? end : next, behavior: calm ? 'auto' : 'smooth' });
  };
  return (
    <button ref={strip} type="button" className="c-rail-more" tabIndex={-1} aria-hidden="true" data-tip={shown} onClick={press} data-testid="rail-more">
      {/* The names need the menu's whole width: the slim menu says More. */}
      <span className="c-ell c-rail-more-names">{stripNames(shown)}</span>
      <span className="c-rail-more-short">More</span>
      <ChevronDown size={16} />
    </button>
  );
}
