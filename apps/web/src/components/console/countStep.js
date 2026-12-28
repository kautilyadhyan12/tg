/** What a minus or a plus makes of the number in the box, as the browser's own number box counts: from an empty box it
 *  starts at nothing, a number between two steps goes to the next step, and it stops at `min` and `max`. The answer is the
 *  words the box then holds, as typing them would give; null where there is nowhere further to go. */
export function countStep(typed, way, { min = null, max = null, step = 1 } = {}) {
  const from = typed === '' ? 0 : Number(typed);
  if (!Number.isFinite(from)) return null;
  const base = min ?? 0;
  const at = (from - base) / step;
  let next = base + (way > 0 ? Math.floor(at) + 1 : Math.ceil(at) - 1) * step;
  if (max !== null && next > max) next = base + Math.floor((max - base) / step) * step;
  if (min !== null && next < min) next = min;
  if (typed !== '' && (way > 0 ? next <= from : next >= from)) return null;
  return String(next);
}

/** What the box keeps of what is typed: letters are dropped, as the browser's own number box drops them, and everything a
 *  number is written with stays. So 1.5 or -5 is given to the form as it was typed, for the form to refuse, and is never
 *  made into 15 or 5. */
export function countTyped(text) {
  return text.replace(/[^0-9.,eE+-]/g, '');
}

/** Whether the box holds a whole number, or nothing yet. */
export const isCount = (typed) => /^[0-9]*$/.test(typed);

/** What the browser's own number box gives a form for what is typed in it: the words, or nothing while they are not a
 *  number yet ("-", "1e"). "1,5" is one and a half; "1,500" could be either, so it is no number, never a guess. */
export function amountOf(typed) {
  const text = typed.trim().replace(/^([+-]?\d+),(\d{1,2})$/, '$1.$2');
  return text !== '' && /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(text) ? text.replace(/\.$/, '') : '';
}
