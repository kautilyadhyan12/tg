import { useId } from 'react';

/** One of two or more to pick, as cards pressed anywhere; the chosen one is outlined. The browser's own radio buttons are
 *  underneath, so Tab, the arrows and Space work as they always did. `choices`: `{ value, title, line, disabled }`;
 *  `onChange` is given the value itself, a number still a number. `stack`: one under the other, where each has a line. */
export default function ChoiceCards({ label, value, onChange, choices, disabled = false, stack = false, testId }) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label={label} className={stack ? 'c-cards c-cards-stack' : 'c-cards'} data-testid={testId}>
      {choices.map((choice) => {
        const on = choice.value === value;
        return (
          <label key={String(choice.value)} className={`c-pickcard${on ? ' c-pickcard-on' : ''}`}>
            <input type="radio" className="c-unseen" name={name} checked={on} disabled={disabled || choice.disabled === true} onChange={() => onChange(choice.value)} />
            <span className="c-s15 c-w6">{choice.title}</span>
            {choice.line ? <span className="c-s14 c-t2">{choice.line}</span> : null}
          </label>
        );
      })}
    </div>
  );
}
