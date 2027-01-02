// THE NEW CONTROLS SEND WHAT THE BROWSER'S OWN SENT (33b). Each is drawn beside the browser's control it replaces, the same
// thing is done to both, and what reaches the page is compared.
import { useState } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ChoiceCards from './ChoiceCards';
import CountInput from './CountInput';
import PickList from './PickList';
import TickLine from './TickLine';
import { countStep } from './countStep';
import { findTyped, moveTo } from './pickKeys';

afterEach(cleanup);

const WAYS = ['Cash', 'UPI', 'Card at the desk', 'Bank transfer', 'Cheque', 'Other'].map((label) => ({ value: label.toLowerCase(), label }));

function Held({ start, children }) {
  const [value, setValue] = useState(start);
  return children(value, setValue);
}
const drawList = (options, start, heard) =>
  render(
    <Held start={start}>
      {(value, set) => (
        <PickList
          label="Paid by"
          options={options}
          value={value}
          onChange={(next) => {
            heard(next);
            set(next);
          }}
        />
      )}
    </Held>,
  );

describe('pick one from a list', () => {
  it("gives the page the same value as the browser's own list, for every line", () => {
    const theirs = vi.fn();
    render(
      <select aria-label="theirs" defaultValue="" onChange={(e) => theirs(e.target.value)}>
        <option value="" />
        {WAYS.map((w) => (
          <option key={w.value} value={w.value}>
            {w.label}
          </option>
        ))}
      </select>,
    );
    const ours = vi.fn();
    drawList(WAYS, null, ours);
    for (const way of WAYS) {
      fireEvent.change(screen.getByLabelText('theirs'), { target: { value: way.value } });
      fireEvent.click(screen.getByRole('combobox', { name: 'Paid by' }));
      fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: way.label }));
      expect(screen.queryByRole('listbox')).toBeNull();
      expect(screen.getByRole('combobox', { name: 'Paid by' }).textContent).toBe(way.label);
    }
    expect(ours.mock.calls).toEqual(theirs.mock.calls);
  });

  it('a number stays a number, and nothing chosen shows the words asking for it', () => {
    const heard = vi.fn();
    const hours = [6, 7, 8, 9, 10].map((h) => ({ value: h, label: `${h} AM` }));
    render(<PickList label="Opens at" options={hours} value={null} onChange={heard} placeholder="Choose a time" />);
    const field = screen.getByRole('combobox', { name: 'Opens at' });
    expect(field.textContent).toBe('Choose a time');
    fireEvent.click(field);
    fireEvent.click(screen.getByRole('option', { name: '8 AM' }));
    expect(heard.mock.calls).toEqual([[8]]);
  });

  it.each([
    ['Enter', 'Enter'],
    [' ', ' '],
    ['ArrowDown', 'Tab'],
  ])('by the keys: %j opens it, the arrows move, %j picks', (opens, picks) => {
    const heard = vi.fn();
    drawList(WAYS, 'cash', heard);
    const field = screen.getByRole('combobox');
    fireEvent.keyDown(field, { key: opens });
    const list = screen.getByRole('listbox');
    expect(field.getAttribute('aria-activedescendant')).toBe(list.children[0].id);
    fireEvent.keyDown(field, { key: 'ArrowDown' });
    fireEvent.keyDown(field, { key: 'ArrowDown' });
    expect(field.getAttribute('aria-activedescendant')).toBe(list.children[2].id);
    // Moving changes nothing until it is picked.
    expect(heard).not.toHaveBeenCalled();
    fireEvent.keyDown(field, { key: picks });
    expect(heard.mock.calls).toEqual([['card at the desk']]);
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('Escape and a press outside leave it as it was, and Escape closes only the list', () => {
    const heard = vi.fn();
    const outer = vi.fn();
    render(
      <div onKeyDown={outer}>
        <PickList label="Paid by" options={WAYS} value="cash" onChange={heard} />
      </div>,
    );
    const field = screen.getByRole('combobox');
    fireEvent.click(field);
    fireEvent.keyDown(field, { key: 'ArrowDown' });
    outer.mockClear();
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(outer).not.toHaveBeenCalled();
    // With the list shut, Escape is the panel's round it.
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(outer).toHaveBeenCalledTimes(1);
    fireEvent.click(field);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(heard).not.toHaveBeenCalled();
  });

  it('a line that cannot be picked is passed over by the keys and does nothing when pressed', () => {
    const heard = vi.fn();
    drawList(WAYS.map((w) => (w.label === 'UPI' ? { ...w, disabled: true } : w)), 'cash', heard);
    const field = screen.getByRole('combobox');
    fireEvent.click(field);
    fireEvent.click(screen.getByRole('option', { name: 'UPI' }));
    expect(heard).not.toHaveBeenCalled();
    fireEvent.keyDown(field, { key: 'ArrowDown' });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(heard.mock.calls).toEqual([['card at the desk']]);
  });

  it('inside a label, picking a line does not open the list again', () => {
    render(
      <label>
        Paid by
        <PickList label="Paid by" options={WAYS} value="cash" onChange={() => {}} />
      </label>,
    );
    fireEvent.click(screen.getByRole('combobox'));
    fireEvent.click(screen.getByRole('option', { name: 'Cheque' }));
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('four or fewer are chips, with no list to open; five are a list', () => {
    const heard = vi.fn();
    drawList(WAYS.slice(0, 4), 'cash', heard);
    expect(screen.queryByRole('combobox')).toBeNull();
    const chips = screen.getAllByRole('radio');
    expect(chips.map((c) => c.checked)).toEqual([true, false, false, false]);
    fireEvent.click(screen.getByLabelText('UPI'));
    expect(heard.mock.calls).toEqual([['upi']]);
    expect(screen.getByLabelText('UPI').checked).toBe(true);
    cleanup();
    drawList(WAYS.slice(0, 5), 'cash', heard);
    expect(screen.getByRole('combobox')).toBeTruthy();
  });
});

describe('the keys of an open list', () => {
  const lines = ['Card', 'Cash', { label: 'Cheque', disabled: true }, 'Bank', 'Cash app'].map((l) => (typeof l === 'string' ? { label: l } : l));
  it.each([
    [-1, 'ArrowDown', 0],
    [-1, 'ArrowUp', 4],
    [1, 'ArrowDown', 3],
    [3, 'ArrowUp', 1],
    [0, 'ArrowUp', 0],
    [4, 'ArrowDown', 4],
    [3, 'Home', 0],
    [0, 'End', 4],
    [0, 'PageDown', 4],
    [4, 'PageUp', 0],
  ])('from line %i, %s goes to line %i', (at, key, to) => expect(moveTo(lines, at, key)).toBe(to));

  it.each([
    [-1, 'b', 3],
    [0, 'c', 1],
    [1, 'c', 4],
    [4, 'c', 0],
    [0, 'cas', 1],
    [1, 'cash a', 4],
    [0, 'cheque', 0],
    [2, 'z', 2],
  ])('from line %i, typing %j goes to line %i', (at, typed, to) => expect(findTyped(lines, at, typed)).toBe(to));
});

describe('choice cards', () => {
  it("send the same value as the browser's own dots, once each, and only one is chosen", () => {
    const heard = vi.fn();
    const choices = [
      { value: 'walk-in', title: 'Walk-in', line: 'Not on your list' },
      { value: 'member', title: 'A member', line: 'Find them by name' },
      { value: 'none', title: 'Nobody', line: null, disabled: true },
    ];
    render(
      <Held start="walk-in">
        {(value, set) => (
          <ChoiceCards
            label="Who is buying"
            value={value}
            choices={choices}
            onChange={(next) => {
              heard(next);
              set(next);
            }}
          />
        )}
      </Held>,
    );
    const [walkIn, member, none] = screen.getAllByRole('radio');
    expect(new Set([walkIn.name, member.name, none.name]).size).toBe(1);
    fireEvent.click(screen.getByText('Find them by name'));
    expect(heard.mock.calls).toEqual([['member']]);
    expect([walkIn.checked, member.checked]).toEqual([false, true]);
    expect(none.disabled).toBe(true);
  });

  // In a browser Enter on a radio button sends the form round it. `fireEvent` says false when the page has stopped that.
  it('Enter on a card picks it and never sends the form', () => {
    const heard = vi.fn();
    render(<ChoiceCards label="When" value="today" onChange={heard} choices={[{ value: 'today', title: 'Today' }, { value: 'renewal', title: 'On the next payment date' }]} />);
    expect(fireEvent.keyDown(screen.getByLabelText('On the next payment date'), { key: 'Enter' })).toBe(false);
    expect(heard.mock.calls).toEqual([['renewal']]);
    expect(fireEvent.keyDown(screen.getByLabelText('Today'), { key: 'Enter' })).toBe(false);
    expect(fireEvent.keyDown(screen.getByLabelText('Today'), { key: 'ArrowDown' })).toBe(true);
  });
});

describe('a tick line', () => {
  it('is ticked by a press anywhere on it, and says whether it is ticked', () => {
    const heard = vi.fn();
    render(
      <Held start={false}>
        {(value, set) => (
          <TickLine
            checked={value}
            note="Take one off each time it is sold."
            onChange={(next) => {
              heard(next);
              set(next);
            }}
          >
            Count how many are in stock
          </TickLine>
        )}
      </Held>,
    );
    const box = screen.getByRole('checkbox', { name: /Count how many are in stock/ });
    fireEvent.click(screen.getByText('Count how many are in stock'));
    expect(box.checked).toBe(true);
    fireEvent.click(screen.getByText('Take one off each time it is sold.'));
    expect(box.checked).toBe(false);
    expect(heard.mock.calls).toEqual([[true], [false]]);
  });
});

describe('a counted number', () => {
  it.each([
    ['2', 1, {}, '3'],
    ['2', -1, {}, '1'],
    ['', 1, { min: 1 }, '1'],
    ['', -1, { min: 1 }, '1'],
    ['', 1, {}, '1'],
    ['1', -1, { min: 1 }, null],
    ['99', 1, { max: 99 }, null],
    ['250', -1, { min: 1, max: 99 }, '99'],
    ['250', 1, { min: 1, max: 99 }, null],
    ['0', 1, { min: 5 }, '5'],
    ['7', 1, { min: 0, step: 5 }, '10'],
    ['7', -1, { min: 0, step: 5 }, '5'],
    ['10', 1, { min: 0, max: 12, step: 5 }, null],
    ['0', -1, { min: 0 }, null],
  ])('from %j, %i with %j is %j', (typed, way, limits, answer) => expect(countStep(typed, way, limits)).toBe(answer));

  it('is typed as the browser’s number box is, and a minus, a plus and the arrows count', () => {
    const heard = vi.fn();
    render(
      <Held start="2">
        {(value, set) => (
          <CountInput
            label="Quantity"
            min={1}
            max={5}
            value={value}
            onChange={(next) => {
              heard(next);
              set(next);
            }}
          />
        )}
      </Held>,
    );
    const box = screen.getByRole('spinbutton', { name: 'Quantity' });
    fireEvent.change(box, { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Quantity: one more' }));
    // At the most it can be, the plus stays where it is and does nothing.
    const more = screen.getByRole('button', { name: 'Quantity: one more' });
    expect(more.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(more);
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    fireEvent.click(screen.getByRole('button', { name: 'Quantity: one less' }));
    fireEvent.change(box, { target: { value: '3kg' } });
    fireEvent.change(box, { target: { value: '' } });
    expect(heard.mock.calls.map(([v]) => v)).toEqual(['4', '5', '4', '3', '3', '']);
    expect(box.value).toBe('');
  });

  // 33b's round one: 1.5 became 15. What was typed is what the form is given, a key at a time as a person types it, so
  // the form can refuse it; a number is never quietly made into another one.
  it.each(['1.5', '-5', '1e2', '1,5', '1,000', '12'])('%s, typed a key at a time, is never another number', (typed) => {
    render(<Held start="">{(value, set) => <CountInput label="Quantity" min={0} value={value} onChange={set} />}</Held>);
    const box = screen.getByRole('spinbutton', { name: 'Quantity' });
    for (const key of typed) fireEvent.change(box, { target: { value: box.value + key } });
    expect(box.value).toBe(typed);
    expect(box.getAttribute('aria-invalid')).toBe(typed === '12' ? null : 'true');
    expect(box.getAttribute('aria-valuenow')).toBe(/,/.test(typed) ? null : String(Number(typed)));
  });
});
