// WHAT A PAYMENT'S FORM STILL HOLDS when Square's answer is read again while its box is open (33c-ii). Pure, so the tests
// read every case without a browser.
import { CARD_ON_FILE_METHOD } from './cardChargeView';
import { TERMINAL_METHOD } from './terminalPayView';

/** The form (`method`, `cardRef`, `terminalId`) held against the newest answer. A way that has gone, a card its bank has
 *  stopped, or a card that another has taken the place of, is given up: nothing is marked until staff choose again, and it
 *  is not chosen by itself if it comes back. A Terminal picked by hand that has gone becomes '', which asks for one again. */
export function heldAgainst(form, { terminals, cardOnFile }) {
  if (form === null) return null;
  const wayGone =
    (form.method === TERMINAL_METHOD && terminals.length === 0) ||
    (form.method === CARD_ON_FILE_METHOD && (cardOnFile === null || cardOnFile.stopped === true || cardOnFile.ref !== form.cardRef));
  const terminalGone = form.terminalId !== undefined && !terminals.some((t) => t.id === form.terminalId);
  if (!wayGone && !terminalGone) return form;
  return { ...form, method: wayGone ? '' : form.method, ...(terminalGone ? { terminalId: '' } : {}) };
}

/** The Terminal the payment goes to; undefined while one must be chosen. The only one is taken where nobody has picked: one
 *  picked and since unpaired is never swapped for the one that is left. */
export function terminalToUse(terminals, picked) {
  if (picked === undefined && terminals.length === 1) return terminals[0];
  return terminals.find((t) => t.id === picked);
}

/** Whether the form asks which Terminal: where there are several, and for as long as one has been picked, so the question
 *  does not leave the screen as the others go. */
export const asksTerminal = (terminals, picked) => terminals.length > 1 || picked !== undefined;
