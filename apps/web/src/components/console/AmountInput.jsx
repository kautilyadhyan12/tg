import { useState } from 'react';
import { amountOf, countTyped } from './countStep';

/** A measured amount, such as grams: typed, with parts of one ("1.5"), and no arrows. What is typed stays as typed while
 *  the form holds its number, so "1." never loses its point. `onChange` is given the words, '' while they are no number. */
export default function AmountInput({ value, onChange, label, disabled = false, style, id }) {
  const held = String(value ?? '');
  const [typed, setTyped] = useState(held);
  const same = typed === held || (held !== '' && amountOf(typed) !== '' && Number(amountOf(typed)) === Number(held)) || (amountOf(typed) === '' && Number(held) === 0);
  return (
    <input
      id={id}
      className="c-input c-num"
      type="text"
      inputMode="decimal"
      autoComplete="off"
      aria-label={label}
      style={style}
      value={same ? typed : held}
      disabled={disabled}
      onChange={(event) => {
        const next = countTyped(event.target.value);
        setTyped(next);
        onChange(amountOf(next));
      }}
    />
  );
}
