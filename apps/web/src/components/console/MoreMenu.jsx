import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, MoreHorizontal } from 'lucide-react';
import { roomAround, useFloating } from './floating';

const PLAIN = 'c-btn c-btn-s';
const SMALL = 'c-btn c-btn-s c-btn-sm';
const UNDER = { shift: 0, up: false, max: null };

/** "More ⋯": the rarer actions of a thing, as gym software keeps them out of the way. Each
 *  item says what it does in one line under its name, runs once and closes the menu.
 *  `label` null draws the ⋯ alone, small, for the end of a line; it then needs `ariaLabel`,
 *  which names the thing it is for. `alignRight` opens the list from the button's right edge.
 *  `compact`: a word on a button as small as the ⋯, for the end of a line. The list opens over the button where there is no
 *  room for it under, so its last line is never behind the foot of the window. */
export default function MoreMenu({ items, disabled = false, label = 'More', ariaLabel, alignRight = false, compact = false }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef(null);
  const button = useRef(null);
  // Escape closes the list alone, and the keys are on its button again.
  const closeByKey = (event) => {
    if (event.key !== 'Escape' || !open) return;
    event.preventDefault();
    event.stopPropagation();
    setOpen(false);
    button.current?.focus();
  };
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => {
      if (wrap.current !== null && !wrap.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);
  useFloating(open);
  // The list stays inside the screen, 16 px from its edges: a ⋯ near the left of a narrow phone
  // (a folded phone's 280 px cover) would otherwise open it past the left edge, out of reach.
  const list = useRef(null);
  const [place, setPlace] = useState(UNDER);
  useLayoutEffect(() => {
    if (!open || list.current === null || button.current === null) {
      setPlace(UNDER);
      return;
    }
    const r = list.current.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const shift = r.left < 16 ? 16 - r.left : r.right > vw - 16 ? Math.max(16 - r.left, vw - 16 - r.right) : 0;
    const { over, under } = roomAround(button.current);
    const tall = list.current.scrollHeight;
    const up = tall > under && over > under;
    const room = up ? over : under;
    // In a window too low for it on either side it scrolls inside itself, two lines at the least.
    setPlace({ shift, up, max: tall > room ? Math.max(room, 120) : null });
  }, [open]);
  const side = alignRight ? 'right-0' : 'right-0 sm:right-auto sm:left-0';
  return (
    <div ref={wrap} className="relative">
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={closeByKey}
        disabled={disabled}
        className={label === null || compact ? SMALL : PLAIN}
      >
        {label}
        {/* A word on a small button ("Refund") opens its choices, as a list's arrow says; the ⋯ alone is More. */}
        {compact && label !== null ? <ChevronDown aria-hidden="true" className="w-4 h-4" /> : <MoreHorizontal aria-hidden="true" className="w-4 h-4" />}
      </button>
      {open ? (
        <div
          ref={list}
          role="menu"
          onKeyDown={closeByKey}
          className={`absolute ${side} ${place.up ? 'bottom-full mb-2' : 'top-full mt-2'} w-72 max-w-[calc(100vw-32px)] rounded-[20px] p-2 z-10 flex flex-col`}
          style={{
            background: 'var(--sheet)',
            border: '1px solid var(--raise-line)',
            boxShadow: 'var(--pop)',
            transform: place.shift === 0 ? undefined : `translateX(${String(Math.round(place.shift))}px)`,
            ...(place.max === null ? {} : { maxHeight: Math.round(place.max), overflowY: 'auto' }),
          }}
        >
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                // The keys go back to the ⋯, so a box this opens hands them back there when it closes.
                button.current?.focus();
                item.onPick();
              }}
              className="w-full text-left rounded-[14px] px-3 py-2.5 min-h-[44px] flex flex-shrink-0 items-start gap-3"
              style={{ color: item.danger ? 'var(--bad)' : 'var(--t1)' }}
            >
              {item.icon ? <item.icon aria-hidden="true" className="w-4 h-4 mt-0.5 flex-shrink-0" /> : <span className="w-4 flex-shrink-0" />}
              <span>
                <span className="block c-s15 c-w5">{item.label}</span>
                {item.hint ? <span className="block c-s14 c-t3">{item.hint}</span> : null}
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
