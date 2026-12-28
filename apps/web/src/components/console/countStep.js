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

/** Only what a whole number can hold is kept as it is typed. */
export function countTyped(text) {
  return text.replace(/[^0-9]/g, '');
}
