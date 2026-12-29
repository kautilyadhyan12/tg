import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';

/** "More plans below", on the plan box's pinned foot while a size is still under it (33d-i). Words, never a button: it
 *  goes once the last size is in sight, and a second press on a button there would land on that size's Subscribe.
 *  `sizes` is how many are listed, so it looks again when they arrive. */
export default function PlansBelow({ boxRef, sizes }) {
  const line = useRef(null);
  const [below, setBelow] = useState(false);
  useEffect(() => {
    const box = boxRef.current;
    if (box === null || typeof ResizeObserver === 'undefined') return undefined;
    const look = () => {
      const last = [...box.querySelectorAll('.c-plan-row')].at(-1);
      const foot = box.querySelector('.c-plan-gate-foot');
      if (last === undefined || foot === null) {
        setBelow(false);
        return;
      }
      // The foot as it is without this line, so the line does not keep itself there.
      const edge = foot.getBoundingClientRect().top + (line.current?.offsetHeight ?? 0);
      setBelow(last.getBoundingClientRect().bottom > edge + 1);
    };
    const changes = new ResizeObserver(look);
    for (const el of [box, ...box.children]) changes.observe(el);
    box.addEventListener('scroll', look, { passive: true });
    return () => {
      changes.disconnect();
      box.removeEventListener('scroll', look);
    };
  }, [boxRef, sizes]);

  if (!below) return null;
  return (
    <p ref={line} className="c-plan-gate-more" data-testid="plans-below">
      More plans below
      <ChevronDown size={16} aria-hidden="true" />
    </p>
  );
}
