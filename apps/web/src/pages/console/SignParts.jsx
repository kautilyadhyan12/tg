import { useId } from 'react';
import { Check } from 'lucide-react';
import { WAIVER_NAME_MAX_CHARS } from '@app/shared';

// What a member reads and fills in to sign (the waiver, a membership agreement), on the page that
// fills the window (`SignPage`, spec Part 3 §17.15): who signs, the paper, their name and the tick.

/** Who signs, where the record holds no date of birth. */
export function WhoSigns({ personName, picked, onPick }) {
  return (
    <div className="flex flex-col gap-2" role="radiogroup" aria-label="Who is signing?">
      <span className="c-label">Who is signing?</span>
      <div className="flex flex-wrap gap-2">
        {[
          { value: 'person', label: personName === '' ? 'This person' : personName },
          { value: 'guardian', label: 'A parent or guardian, for someone under 18' },
        ].map((choice) => (
          <button
            key={choice.value}
            type="button"
            role="radio"
            aria-checked={picked === choice.value}
            onClick={() => onPick(choice.value)}
            className={picked === choice.value ? 'c-chip c-chip-on' : 'c-chip'}
          >
            {choice.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The paper at its full length: the page scrolls, never a box inside it. */
export function SignPaper({ label, text }) {
  return (
    <div role="region" aria-label={label} className="c-handed-paper">
      {text}
    </div>
  );
}

export function SignHere({ nameLabel, name, onName, agree, agreed, onAgree, disabled }) {
  const nameId = useId();
  return (
    <>
      <label htmlFor={nameId} className="flex flex-col gap-1.5">
        <span className="c-label">{nameLabel}</span>
        <input
          id={nameId}
          type="text"
          autoComplete="off"
          value={name}
          onChange={(event) => onName(event.target.value)}
          disabled={disabled}
          maxLength={WAIVER_NAME_MAX_CHARS}
          className="c-input"
        />
      </label>
      <button type="button" role="checkbox" aria-checked={agreed} onClick={() => onAgree(!agreed)} disabled={disabled} className="self-start flex items-start gap-3 min-h-11 text-left">
        <span className={agreed ? 'c-check c-check-on mt-px' : 'c-check mt-px'}>{agreed ? <Check aria-hidden="true" className="w-3.5 h-3.5" strokeWidth={3} /> : null}</span>
        <span className="c-s16 c-w5 c-t1">{agree}</span>
      </button>
    </>
  );
}
