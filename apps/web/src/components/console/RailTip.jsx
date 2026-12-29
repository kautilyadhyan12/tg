import { useEffect, useState } from 'react';

/** The name of what the pointer or the keys are on, beside the collapsed menu, where a page is only its picture
 *  (spec Part 3 §17.13). It reads `data-tip` off the menu's own lines. A screen reader has each name already. */
export default function RailTip({ railRef }) {
  const [tip, setTip] = useState(null);
  useEffect(() => {
    const rail = railRef.current;
    if (rail === null) return undefined;
    const hide = () => setTip(null);
    const show = (event) => {
      const el = event.target.closest('[data-tip]');
      if (el === null) {
        hide();
        return;
      }
      const box = el.getBoundingClientRect();
      setTip({ words: el.dataset.tip, top: Math.round(box.top + box.height / 2) });
    };
    // A press puts the keys on the line too: only the keys themselves bring the name up.
    const showForKeys = (event) => {
      if (event.target.matches(':focus-visible')) show(event);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') hide();
    };
    rail.addEventListener('pointerover', show);
    rail.addEventListener('pointerleave', hide);
    rail.addEventListener('pointerdown', hide);
    rail.addEventListener('focusin', showForKeys);
    rail.addEventListener('focusout', hide);
    rail.addEventListener('scroll', hide, { capture: true, passive: true });
    document.addEventListener('keydown', onKey);
    return () => {
      rail.removeEventListener('pointerover', show);
      rail.removeEventListener('pointerleave', hide);
      rail.removeEventListener('pointerdown', hide);
      rail.removeEventListener('focusin', showForKeys);
      rail.removeEventListener('focusout', hide);
      rail.removeEventListener('scroll', hide, { capture: true });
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
