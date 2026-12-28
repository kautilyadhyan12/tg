/** The keys of a row to pick one from, as the browser's own radio buttons have them: an arrow moves to the next one and
 *  picks it, round from the last to the first, past any that cannot be picked; Home and End go to the ends. Space and
 *  Enter press the one the keys are on, as on any button. */
export function radioKeys(event, group) {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
  if (step === undefined && event.key !== 'Home' && event.key !== 'End') return;
  const all = [...(group?.querySelectorAll('[role="radio"]:not(:disabled)') ?? [])];
  if (all.length === 0) return;
  event.preventDefault();
  const at = all.indexOf(document.activeElement);
  const next = event.key === 'Home' ? all[0] : event.key === 'End' ? all[all.length - 1] : all[(at + step + all.length) % all.length];
  next.focus();
  next.click();
}
