import { useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { OpenUnder } from './ConsoleBoxes';
import { moveTo } from './pickKeys';
import { findZones, sameZone, zoneChoices, zoneWords } from './timeZoneWords';

/** The lines as they are found, under a box to search them. */
function Zones({ zones, held, country, value, label, now, onPick }) {
  const listId = useId();
  const [typed, setTyped] = useState('');
  const [at, setAt] = useState(-1);
  const choices = useMemo(() => zoneChoices(zones, held, country, now), [zones, held, country, now]);
  const found = findZones(choices, typed);
  const move = (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      const line = found[at] ?? (typed.trim() !== '' && found.length === 1 ? found[0] : undefined);
      if (line !== undefined) onPick(line.value);
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp'].includes(event.key)) return;
    event.preventDefault();
    const next = moveTo(found, at, event.key);
    setAt(next);
    document.getElementById(`${listId}-${String(next)}`)?.scrollIntoView?.({ block: 'nearest' });
  };
  return (
    <>
      <div className="c-search">
        <Search aria-hidden="true" className="w-4 h-4" />
        <input
          className="c-input"
          role="combobox"
          aria-label={`Search ${label.toLowerCase()}s`}
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={at === -1 ? undefined : `${listId}-${String(at)}`}
          placeholder="Search a city or a country"
          autoComplete="off"
          value={typed}
          onChange={(event) => {
            setTyped(event.target.value);
            setAt(-1);
          }}
          onKeyDown={move}
          data-autofocus
        />
      </div>
      {found.length === 0 ? (
        <p className="c-s14 c-t2 m-0" role="status">
          No match. Try the nearest big city, or your country.
        </p>
      ) : (
        <div id={listId} role="listbox" aria-label={label} className="c-zone-list">
          {found.map((choice, i) => {
            const on = value !== '' && sameZone(choice.value, value);
            return (
              <div
                key={choice.value}
                id={`${listId}-${String(i)}`}
                role="option"
                aria-selected={on}
                className={`c-opt c-pickline${i === at ? ' c-pickline-at' : ''}`}
                onClick={() => onPick(choice.value)}
              >
                <span className="min-w-0">{choice.label}</span>
                {on ? <Check aria-hidden="true" className="w-[18px] h-[18px] flex-shrink-0" /> : null}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

/** The time zone, as a place and its hours from GMT, with a search. `value` and what `onChange` is given are the code, as
 *  ever. `zones`: this browser's own; `held`: codes that must be in the list as they are spelled; `country`: whose zones
 *  come first. */
export default function ZonePick({ label, value, onChange, zones, held, country, disabled = false }) {
  const field = useRef(null);
  const [open, setOpen] = useState(false);
  const [now] = useState(() => new Date());
  return (
    <>
      <button
        ref={field}
        type="button"
        value={value}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen(true)}
        className="c-sel text-left"
      >
        <span className={value === '' ? 'c-ell c-t3' : 'c-ell c-t1'}>{value === '' ? `Choose a ${label.toLowerCase()}` : zoneWords(value, now)}</span>
        <ChevronDown aria-hidden="true" className="w-[18px] h-[18px] flex-shrink-0 c-t2" />
      </button>
      {open ? (
        <OpenUnder anchorRef={field} label={`${label}: search and pick`} onClose={() => setOpen(false)}>
          <Zones
            zones={zones}
            held={held}
            country={country}
            value={value}
            label={label}
            now={now}
            onPick={(zone) => {
              setOpen(false);
              if (value === '' || !sameZone(zone, value)) onChange(zone);
            }}
          />
        </OpenUnder>
      ) : null}
    </>
  );
}
