import { Check } from 'lucide-react';

/** A tick alone, where its row says what it is for: a list of people. `label` names it: "Select Asha Rao". */
export default function TickBox({ checked, onChange, disabled = false, label, testId }) {
  return (
    <label className="c-tickcell c-tickbox">
      <input type="checkbox" className="c-unseen" aria-label={label} checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} data-testid={testId} />
      <span aria-hidden="true" className={checked ? 'c-check c-check-on' : 'c-check'}>
        {checked ? <Check className="w-4 h-4" strokeWidth={3} /> : null}
      </span>
    </label>
  );
}

/** One of several that can be on together, as a chip. */
export function TickChip({ checked, onChange, disabled = false, className = '', children }) {
  return (
    <label className={`c-chip c-pickchip${checked ? ' c-chip-on' : ''} ${className}`.trim()}>
      <input type="checkbox" className="c-unseen" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
      {children}
    </label>
  );
}
