import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { roomAround, useFloating } from './floating';
import { findTyped, moveTo, pickNotSend } from './pickKeys';

/** With this many or fewer to pick from there is no list to open: they are buttons side by side. */
export const CHIPS_AT_MOST = 4;
const MOVES = ['ArrowDown', 'ArrowUp', 'Home', 'End', 'PageUp', 'PageDown'];
const LINE_PX = 44;
const GAP_PX = 8;
const TYPING_MS = 700;

/** Pick one from a list. Four or fewer are chips; more open the console's own list, each line full size and the chosen one
 *  ticked. Keys as in the browser's own list: Space, Enter or an arrow opens it, the arrows and typing move, Enter, Space
 *  or Tab picks, Escape leaves it as it was. `options`: `{ value, label, disabled, group }`, those of one `group` together
 *  under its words; `onChange` is given the value. `chips` false keeps a list where buttons have no room: a row of filters. `width`: the most a list
 *  takes of its line. `invalid`: this is what the form refused. */
export default function PickList({ label, value, onChange, options, placeholder = 'Choose', disabled = false, chips = options.length <= CHIPS_AT_MOST && !options.some((o) => o.group), width, id, invalid = false, testId }) {
  return chips ? (
    <PickChips label={label} value={value} onChange={onChange} options={options} disabled={disabled} invalid={invalid} testId={testId} />
  ) : (
    <PickMenu label={label} value={value} onChange={onChange} options={options} placeholder={placeholder} disabled={disabled} width={width} id={id} invalid={invalid} testId={testId} />
  );
}

/** Chips over the browser's own radio buttons. */
function PickChips({ label, value, onChange, options, disabled, invalid, testId }) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label={label} aria-invalid={invalid ? 'true' : undefined} className="c-flow-s" data-testid={testId}>
      {options.map((option) => {
        const on = option.value === value;
        return (
          <label key={String(option.value)} className={`c-chip c-pickchip${on ? ' c-chip-on' : ''}`}>
            <input type="radio" className="c-unseen" name={name} checked={on} disabled={disabled || option.disabled === true} onChange={() => onChange(option.value)} onKeyDown={pickNotSend} />
            {option.label}
          </label>
        );
      })}
    </div>
  );
}

function PickMenu({ label, value, onChange, options, placeholder, disabled, width, id, invalid, testId }) {
  const listId = useId();
  const field = useRef(null);
  const list = useRef(null);
  const typing = useRef({ text: '', at: 0 });
  const chosen = options.findIndex((o) => o.value === value);
  const [open, setOpen] = useState(false);
  // The line the keys are on. The focus itself stays on the field, as in the browser's own list.
  const [at, setAt] = useState(-1);
  const [room, setRoom] = useState({ up: false, max: 320 });
  useFloating(open);

  const show = () => {
    const { over, under } = roomAround(field.current);
    const groups = new Set(options.map((o) => o.group).filter(Boolean)).size;
    const wants = Math.min(320, (options.length + groups) * LINE_PX + 16);
    const up = wants > under && over > under;
    setRoom({ up, max: Math.max(3 * LINE_PX + 16, Math.min(320, up ? over : under)) });
    setAt(chosen);
    typing.current = { text: '', at: 0 };
    setOpen(true);
  };
  const pick = (i) => {
    const option = options[i];
    setOpen(false);
    if (option === undefined || option.disabled === true || i === chosen) return;
    onChange(option.value);
  };

  useEffect(() => {
    if (!open) return undefined;
    const away = (event) => {
      if (!field.current?.contains(event.target) && !list.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  // The line the keys are on is kept in sight, moving the list alone and never the page.
  useLayoutEffect(() => {
    if (!open || at === -1) return;
    const box = list.current;
    const line = box?.querySelector(`[data-line="${String(at)}"]`) ?? null;
    if (box === null || line === null) return;
    if (line.offsetTop < box.scrollTop) box.scrollTop = line.offsetTop - GAP_PX;
    else if (line.offsetTop + line.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = line.offsetTop + line.offsetHeight - box.clientHeight + GAP_PX;
  }, [open, at]);

  const typed = (event) => {
    const now = event.timeStamp;
    const text = now - typing.current.at > TYPING_MS ? event.key : typing.current.text + event.key;
    typing.current = { text, at: now };
    const found = findTyped(options, open ? at : chosen, text);
    // A letter on the closed list picks at once, as the browser's own does.
    if (open) setAt(found);
    else if (found !== chosen) pick(found);
  };

  const onKey = (event) => {
    const letter = event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey;
    if (letter) {
      event.preventDefault();
      typed(event);
      return;
    }
    if (!open) {
      if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        show();
      }
      return;
    }
    if (MOVES.includes(event.key)) {
      event.preventDefault();
      setAt(moveTo(options, at, event.key));
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      pick(at);
    } else if (event.key === 'Tab') {
      pick(at);
    } else if (event.key === 'Escape') {
      // Only the list closes: a panel round it stays open.
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    }
  };

  // Lines of one `group` that follow each other are under its name, in sight and to a screen reader.
  const runs = [];
  options.forEach((option, i) => {
    const group = option.group ?? null;
    if (runs.length > 0 && runs[runs.length - 1].group === group) runs[runs.length - 1].lines.push(i);
    else runs.push({ group, lines: [i] });
  });
  const line = (i) => {
    const option = options[i];
    return (
      <div
        key={String(option.value)}
        data-line={i}
        id={`${listId}-${String(i)}`}
        role="option"
        aria-selected={i === chosen}
        aria-disabled={option.disabled === true ? 'true' : undefined}
        className={`c-opt c-pickline${i === at ? ' c-pickline-at' : ''}`}
        onPointerMove={() => setAt(option.disabled === true ? at : i)}
        onPointerDown={(event) => event.preventDefault()}
        onClick={(event) => {
          // Never passed on to a label round the field, which would press the field again.
          event.preventDefault();
          if (option.disabled !== true) pick(i);
        }}
      >
        <span className="min-w-0">{option.label}</span>
        {i === chosen ? <Check aria-hidden="true" className="w-[18px] h-[18px] flex-shrink-0" /> : null}
      </div>
    );
  };

  return (
    <div className="c-picklist" style={width === undefined ? undefined : { maxWidth: width }}>
      <button
        ref={field}
        id={id}
        type="button"
        value={String(value ?? '')}
        role="combobox"
        className="c-sel text-left"
        aria-label={label}
        aria-invalid={invalid ? 'true' : undefined}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && at !== -1 ? `${listId}-${String(at)}` : undefined}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKey}
        data-testid={testId}
      >
        <span className={chosen === -1 ? 'c-ell c-t3' : 'c-ell c-t1'}>{chosen === -1 ? placeholder : options[chosen].label}</span>
        <ChevronDown aria-hidden="true" className="w-[18px] h-[18px] flex-shrink-0 c-t2" />
      </button>
      {open ? (
        <div ref={list} id={listId} role="listbox" aria-label={label} className={`c-sel-list c-picklist-list${room.up ? ' c-picklist-up' : ''}`} style={{ maxHeight: room.max }}>
          {runs.map((run) =>
            run.group === null ? (
              run.lines.map(line)
            ) : (
              <div key={`${run.group}-${String(run.lines[0])}`} role="group" aria-label={run.group}>
                <div aria-hidden="true" className="c-pickgroup">
                  {run.group}
                </div>
                {run.lines.map(line)}
              </div>
            ),
          )}
        </div>
      ) : null}
    </div>
  );
}
