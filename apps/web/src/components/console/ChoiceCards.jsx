import { useId } from 'react';
import { pickNotSend } from './pickKeys';

/** One of two or more to pick, as cards pressed anywhere; the chosen one is outlined. The browser's own radio buttons are
 *  underneath, so Tab, the arrows and Space work as they always did; Enter picks and never sends the form, as on a chip or a
 *  way to pay. `choices`: `{ value, title, line, disabled }`; `onChange` is given the value itself, a number still a number.
 *  `stack`: one under the other, where each has a line. `two`: two to a row where there is room, for a list that would push its
 *  form's buttons out of the window. `invalid`: this is what the form refused. */
export default function ChoiceCards({ label, value, onChange, choices, disabled = false, stack = false, two = false, invalid = false, testId }) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label={label} aria-invalid={invalid ? 'true' : undefined} className={`c-cards${stack ? ' c-cards-stack' : ''}${two ? ' c-cards-two' : ''}`} data-testid={testId}>
      {choices.map((choice) => {
        const on = choice.value === value;
        return (
          <label key={String(choice.value)} className={`c-pickcard${on ? ' c-pickcard-on' : ''}`}>
            <input type="radio" className="c-unseen" name={name} checked={on} disabled={disabled || choice.disabled === true} onChange={() => onChange(choice.value)} onKeyDown={pickNotSend} />
            <span className="c-s15 c-w6">{choice.title}</span>
            {choice.line ? <span className="c-s14 c-t2">{choice.line}</span> : null}
          </label>
        );
      })}
    </div>
  );
}
