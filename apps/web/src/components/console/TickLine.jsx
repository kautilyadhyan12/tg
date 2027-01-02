import { Check } from 'lucide-react';

/** A tick box as a whole line to press, lit once it is ticked. The browser's own box is underneath, so its label, its keys
 *  and a screen reader work as they always did; `onChange` is given whether it is ticked. `invalid`: this is what the form refused. */
export default function TickLine({ checked, onChange, disabled = false, note = null, invalid = false, testId, children }) {
  return (
    <label className={`c-tickline${checked ? ' c-tickline-on' : ''}`}>
      <input type="checkbox" className="c-unseen" checked={checked} disabled={disabled} aria-invalid={invalid ? 'true' : undefined} onChange={(event) => onChange(event.target.checked)} data-testid={testId} />
      <span aria-hidden="true" className={checked ? 'c-check c-check-on' : 'c-check'}>
        {checked ? <Check className="w-4 h-4" strokeWidth={3} /> : null}
      </span>
      <span className="c-tickline-words">
        <span>{children}</span>
        {note !== null ? <span className="c-s14 c-t2">{note}</span> : null}
      </span>
    </label>
  );
}
