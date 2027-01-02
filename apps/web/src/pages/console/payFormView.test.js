// A payment's form against Square's newest answer: it never holds a way, a card or a Terminal that staff did not choose.
import { describe, expect, it } from 'vitest';
import { asksTerminal, heldAgainst, terminalToUse } from './payFormView';

const DESK = { id: 'desk' };
const BACK = { id: 'back' };
const VISA = { ref: 'maya:1', stopped: false };
const at = (terminals, cardOnFile = null) => ({ terminals, cardOnFile });
const form = (over = {}) => ({ requestKey: 'k', amount: '49.99', method: '', ...over });

describe('what the form still holds', () => {
  it.each([
    ['nothing chosen', form(), at([]), ''],
    ['cash, with Square gone', form({ method: 'cash' }), at([]), 'cash'],
    ['UPI, with Square come', form({ method: 'upi' }), at([DESK], VISA), 'upi'],
    ['the Terminal, still there', form({ method: 'terminal' }), at([DESK]), 'terminal'],
    ['the Terminal, with none left', form({ method: 'terminal' }), at([], VISA), ''],
    ['the card, still there', form({ method: 'card_on_file', cardRef: 'maya:1' }), at([], VISA), 'card_on_file'],
    ['the card, removed', form({ method: 'card_on_file', cardRef: 'maya:1' }), at([DESK]), ''],
    ['the card, stopped', form({ method: 'card_on_file', cardRef: 'maya:1' }), at([DESK], { ...VISA, stopped: true }), ''],
    ['another card of theirs', form({ method: 'card_on_file', cardRef: 'maya:1' }), at([DESK], { ...VISA, ref: 'maya:2' }), ''],
    ["their new payer's card", form({ method: 'card_on_file', cardRef: 'maya:1' }), at([DESK], { ...VISA, ref: 'priya:1' }), ''],
  ])('%s', (_name, had, now, method) => {
    expect(heldAgainst(had, now)).toEqual({ ...had, method });
  });

  it('a way that went and came back is not chosen again by itself', () => {
    const card = heldAgainst(form({ method: 'card_on_file', cardRef: 'maya:1' }), at([DESK]));
    expect(heldAgainst(card, at([DESK], VISA)).method).toBe('');
    const terminal = heldAgainst(form({ method: 'terminal' }), at([]));
    expect(heldAgainst(terminal, at([DESK])).method).toBe('');
  });

  it('a Terminal picked by hand that went is asked for again, also when it comes back; no form stays no form', () => {
    const gone = heldAgainst(form({ method: 'terminal', terminalId: 'back' }), at([DESK]));
    expect(gone).toMatchObject({ method: 'terminal', terminalId: '' });
    expect(heldAgainst(gone, at([DESK, BACK])).terminalId).toBe('');
    expect(heldAgainst(null, at([]))).toBeNull();
  });
});

describe('the Terminal the payment goes to', () => {
  it.each([
    ['none', [], undefined, undefined, false],
    ['the only one, nobody asked', [DESK], undefined, DESK, false],
    ['one of two, not picked yet', [DESK, BACK], undefined, undefined, true],
    ['one of two, picked', [DESK, BACK], 'back', BACK, true],
    ['the one left after the picked one went', [DESK], '', undefined, true],
    ['the one left, then picked', [DESK], 'desk', DESK, true],
  ])('%s', (_name, terminals, picked, used, asked) => {
    expect(terminalToUse(terminals, picked)).toBe(used);
    expect(asksTerminal(terminals, picked)).toBe(asked);
  });
});
