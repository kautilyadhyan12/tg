import { useEffect, useState } from 'react';

/** The name of what the pointer or the keys are on, beside the collapsed menu, where a page is only its picture
 *  (spec Part 3 §17.13). It reads `data-tip` off the menu's own lines. A screen reader has each name already. */
export default function RailTip({ railRef }) {
  const [tip, setTip] = useState(null);
  useEffect(() => {
    const rail = railRef.current;
    if (rail === null) return undefined;
    // What the name follows when the menu scrolls: the keys' own line, or wherever the pointer is.
    let by = null;
    let pointer = { x: 0, y: 0 };
    const hide = () => {
      by = null;
      setTip(null);
    };
    const name = (el) => {
      const box = el.getBoundingClientRect();
      setTip({ words: el.dataset.tip, top: Math.round(box.top + box.height / 2) });
    };
    const onOver = (event) => {
      const still = event.clientX === pointer.x && event.clientY === pointer.y;
      // The browser says it again when the keys scroll a line under a pointer nobody moved.
      if (by === 'keys' && still) return;
      pointer = { x: event.clientX, y: event.clientY };
      const el = event.target.closest('[data-tip]');
      by = 'pointer';
      if (el === null) setTip(null);
      else name(el);
    };
    const onMove = (event) => {
      pointer = { x: event.clientX, y: event.clientY };
    };
    // A press puts the keys on the line too: only the keys themselves bring the name up.
    const onFocus = (event) => {
      const el = event.target.closest('[data-tip]');
      if (el === null || !event.target.matches(':focus-visible')) return;
      by = 'keys';
      name(el);
    };
    const onScroll = () => {
      if (by === null) return;
      let at = pointer;
      if (by === 'keys') {
        const box = document.activeElement.getBoundingClientRect();
        at = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
      }
      // Whatever is in sight there now; the strip's own words are about to change, so it is not named.
      const el = document.elementFromPoint(at.x, at.y)?.closest('[data-tip]:not(.c-rail-more)') ?? null;
      if (el === null || !rail.contains(el) || (by === 'keys' && !el.contains(document.activeElement))) setTip(null);
      else name(el);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') hide();
    };
    rail.addEventListener('pointerover', onOver);
    rail.addEventListener('pointermove', onMove, { passive: true });
    rail.addEventListener('pointerleave', hide);
    rail.addEventListener('pointerdown', hide);
    rail.addEventListener('focusin', onFocus);
    rail.addEventListener('focusout', hide);
    rail.addEventListener('scroll', onScroll, { capture: true, passive: true });
    document.addEventListener('keydown', onKey);
    return () => {
      rail.removeEventListener('pointerover', onOver);
      rail.removeEventListener('pointermove', onMove);
      rail.removeEventListener('pointerleave', hide);
      rail.removeEventListener('pointerdown', hide);
      rail.removeEventListener('focusin', onFocus);
      rail.removeEventListener('focusout', hide);
      rail.removeEventListener('scroll', onScroll, { capture: true });
      document.removeEventListener('keydown', onKey);
    };
  }, [railRef]);
  if (tip === null) return null;
  return (
    <span className="c-rail-tip" style={{ top: tip.top }} aria-hidden="true" data-testid="rail-tip">
      {tip.words}
    </span>
  );
}
