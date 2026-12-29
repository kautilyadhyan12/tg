import { useEffect, useId, useState } from 'react';
import { pickNotSend } from './pickKeys';

/** How long a way that has just come takes no press: a second line of them moves the form's own button down, and the
 *  finger on its way to that button must not choose another way to pay. */
const SETTLE_MS = 1000;

/** The ways in the places they were first drawn in. One that comes later goes after them, and one that has gone keeps its
 *  place, switched off: Square's ways can come and go while a payment's form is open, and a press must never land on a way
 *  that has just moved under it. */
function useKeptPlaces(choices) {
  const [places, setPlaces] = useState(choices);
  const [settled, setSettled] = useState(choices.length);
  const late = choices.filter((c) => !places.some((p) => p.value === c.value));
  if (late.length > 0) setPlaces([...places, ...late]);
  useEffect(() => {
    if (settled === places.length) return undefined;
    const timer = setTimeout(() => setSettled(places.length), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [settled, places.length]);
  return [...places, ...late].map((p, i) => {
    const now = choices.find((c) => c.value === p.value);
    return now === undefined || i >= settled ? { ...p, ...now, disabled: true } : now;
  });
}

/** How it was paid, or given back: each way a button of its own, all of them in sight, the chosen one marked (33a). The
 *  browser's own radio buttons are over them. `choices`: `{ value, label, disabled }`. `row`: all in one line in the order
 *  given, as beside Sell's button; otherwise each keeps its place (`useKeptPlaces`). */
export default function PayWays({ label = 'Payment method', value, onChange, choices, disabled = false, row = false }) {
  const id = useId();
  const kept = useKeptPlaces(choices);
  const shown = row ? choices : kept;
  return (
    <div className="flex flex-col gap-1.5">
      <span id={id} className="c-label">
        {label}
      </span>
      <div role="radiogroup" aria-labelledby={id} className={row ? 'c-ways' : 'c-ways c-ways-kept'} style={row ? { '--ways': choices.length } : undefined}>
        {shown.map((c) => (
          <label key={c.value} className="c-way">
            <input
              type="radio"
              name={id}
              value={c.value}
              checked={value === c.value}
              disabled={disabled || c.disabled === true}
              onChange={() => onChange(c.value)}
              // Pressing the one already marked is choosing it too: a Terminal found a moment later must not replace it.
              onClick={() => {
                if (value === c.value) onChange(c.value);
              }}
              onKeyDown={pickNotSend}
            />
            <span className="c-way-face">{c.label}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
