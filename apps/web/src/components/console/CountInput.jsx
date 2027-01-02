import { Minus, Plus } from 'lucide-react';
import { countStep, countTyped, isCount } from './countStep';

/** A counted number: a minus and a plus beside it, and the number itself still typed. `onChange` is given the words in the
 *  box, as the browser's number box gives them. The arrow keys count too. `label` names it: "Quantity". `invalid`: this is what the form refused. */
export default function CountInput({ value, onChange, label, min = 0, max = null, step = 1, disabled = false, invalid = false, placeholder, id, testId }) {
  const typed = String(value ?? '');
  const limits = { min, max, step };
  const go = (way) => {
    const next = countStep(typed, way, limits);
    if (next !== null && !disabled) onChange(next);
  };
  // At its end a button stays under the finger and under the keys, and does nothing.
  const press = (way, name, Icon) => {
    const ended = countStep(typed, way, limits) === null;
    return (
      <button type="button" className="c-count-btn" aria-label={`${label}: ${name}`} aria-disabled={ended ? 'true' : undefined} disabled={disabled} onClick={() => go(way)}>
        <Icon size={20} aria-hidden="true" />
      </button>
    );
  };
  return (
    <span className="c-count-in" data-testid={testId}>
      {press(-1, 'one less', Minus)}
      <input
        id={id}
        className="c-input c-num"
        type="text"
        inputMode="numeric"
        autoComplete="off"
        role="spinbutton"
        aria-label={label}
        aria-valuenow={typed === '' || !Number.isFinite(Number(typed)) ? undefined : Number(typed)}
        aria-invalid={isCount(typed) && !invalid ? undefined : true}
        aria-valuemin={min ?? undefined}
        aria-valuemax={max ?? undefined}
        placeholder={placeholder}
        value={typed}
        disabled={disabled}
        onChange={(event) => onChange(countTyped(event.target.value))}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
          event.preventDefault();
          go(event.key === 'ArrowUp' ? 1 : -1);
        }}
      />
      {press(1, 'one more', Plus)}
    </span>
  );
}
