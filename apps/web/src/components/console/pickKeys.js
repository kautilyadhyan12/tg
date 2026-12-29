/** Where the keys take an open list, as the browser's own list goes: the arrows one line, Home and End to the ends, a page
 *  key ten lines, past any that cannot be picked. `at` is the line they are on, -1 for none. */
export function moveTo(options, at, key) {
  const can = (i) => options[i] !== undefined && options[i].disabled !== true;
  const from = (start, way) => {
    for (let i = start; i >= 0 && i < options.length; i += way) if (can(i)) return i;
    return null;
  };
  const last = options.length - 1;
  switch (key) {
    case 'ArrowDown': return from(at + 1, 1) ?? at;
    case 'ArrowUp': return at === -1 ? (from(last, -1) ?? at) : (from(at - 1, -1) ?? at);
    case 'Home': return from(0, 1) ?? at;
    case 'End': return from(last, -1) ?? at;
    case 'PageDown': return from(Math.min(last, Math.max(at, 0) + 10), -1) ?? at;
    case 'PageUp': return from(Math.max(0, at - 10), 1) ?? at;
    default: return at;
  }
}

/** The line whose words start with what was typed, from the one the keys are on. The same letter again goes to the next
 *  line that starts with it. */
export function findTyped(options, at, typed) {
  const same = [...typed].every((c) => c === typed[0]);
  const asked = (same ? typed.slice(0, 1) : typed).toLowerCase();
  const start = same ? at + 1 : Math.max(at, 0);
  for (let n = 0; n < options.length; n += 1) {
    const i = (start + n) % options.length;
    if (options[i].disabled !== true && String(options[i].label).toLowerCase().startsWith(asked)) return i;
  }
  return at;
}

/** Enter on one of a row of buttons picks it, and is never passed on to the form round it: in a browser Enter on a radio
 *  button sends the form, and a payment would be recorded by somebody who only meant to choose how it was paid. */
export function pickNotSend(event) {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  // The one already marked too, as a press on it does: on Sell that keeps Cash when a Terminal is found.
  event.currentTarget.click();
}
