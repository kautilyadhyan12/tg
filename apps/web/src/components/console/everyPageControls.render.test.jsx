// WHAT IS SAVED IS WHAT WAS PICKED (33c). The worst this job could do to a person is keep something other than what they
// pressed: a class at another time, a permission nobody ticked. Each control that takes the place of a browser's own is
// given the same thing as the browser's, and what the form hears is compared.
import { useState } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bookingSettingsDraft, bookingSettingsProblem } from '../../pages/console/bookingsEndView';
import { challengeProblem, newChallengeDraft } from '../../pages/console/challengesView';
import { runFieldsProblem } from '../../pages/console/classesView';
import { eventProblem, newEventDraft } from '../../pages/console/eventsView';
import { hoursDraft, hoursFormProblem } from '../../pages/console/personalTrainingView';
import { linesOf, pickDay, pickLine, pickTime } from '../../test-pickers';
import AmountInput from './AmountInput';
import { amountOf } from './countStep';
import { MiddleBox, SidePanel } from './ConsoleBoxes';
import DatePick from './DatePick';
import { keepWidth } from './floating';
import PickField from './PickField';
import PickList from './PickList';
import TickBox, { TickChip } from './TickBox';
import TickLine from './TickLine';
import TimePick from './TimePick';
import ZonePick from './ZonePick';

afterEach(cleanup);

function Held({ start, heard, children }) {
  const [value, setValue] = useState(start);
  return children(value, (next) => {
    heard?.(next);
    setValue(next);
  });
}
const last = (heard) => heard.mock.calls.at(-1)?.[0];
const drawTime = ({ start = '', clock = '24h', kind = 'opens', heard = vi.fn(), ...rest } = {}) => {
  render(<Held start={start} heard={heard}>{(value, set) => <TimePick label="Start time" kind={kind} value={value} clockFormat={clock} onChange={set} {...rest} />}</Held>);
  return heard;
};
const field = () => screen.getByRole('button', { name: 'Start time' });

describe('a time is saved as it was picked', () => {
  it('on a 24-hour clock, every hour and every five minutes', () => {
    for (let h = 0; h < 24; h += 1) {
      const hour = String(h).padStart(2, '0');
      const minute = String((h * 5) % 60).padStart(2, '0');
      const heard = drawTime();
      pickTime('Start time', { hour, minute });
      expect(last(heard)).toBe(`${hour}:${minute}`);
      expect(field().textContent).toBe(`${hour}:${minute}`);
      cleanup();
    }
  });

  // Written out, not worked out: midnight and noon are where a 12-hour clock goes wrong.
  it.each([
    ['12', '00', 'AM', '00:00', '12:00 AM'],
    ['12', '30', 'AM', '00:30', '12:30 AM'],
    ['1', '05', 'AM', '01:05', '1:05 AM'],
    ['6', '30', 'AM', '06:30', '6:30 AM'],
    ['11', '55', 'AM', '11:55', '11:55 AM'],
    ['12', '00', 'PM', '12:00', '12:00 PM'],
    ['12', '45', 'PM', '12:45', '12:45 PM'],
    ['1', '00', 'PM', '13:00', '1:00 PM'],
    ['6', '15', 'PM', '18:15', '6:15 PM'],
    ['11', '55', 'PM', '23:55', '11:55 PM'],
  ])('on a 12-hour clock, %s:%s %s is %s', (hour, minute, meridiem, saved, shown) => {
    const heard = drawTime({ clock: '12h' });
    pickTime('Start time', { hour, minute, meridiem });
    expect(last(heard)).toBe(saved);
    expect(field().textContent).toBe(shown);
    expect(field().value).toBe(saved);
  });

  it('nothing is chosen for the person: a time half picked is no time to the form, and the box still shows the half', () => {
    const heard = drawTime();
    expect(field().textContent).toBe('Pick a time');
    pickTime('Start time', { hour: '06' });
    expect(heard.mock.calls).toEqual([['']]);
    expect(field().textContent).toBe('06:--');
    pickTime('Start time', { minute: '30' });
    expect(last(heard)).toBe('06:30');
  });

  it('changing the hour keeps the minutes, and Clear takes the time away', () => {
    const heard = drawTime({ start: '18:45' });
    pickTime('Start time', { hour: '19' });
    expect(last(heard)).toBe('19:45');
    fireEvent.click(field());
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(last(heard)).toBe('');
  });

  it('midnight at the end of the day is offered to a closing time only, and has no minutes', () => {
    const heard = drawTime({ start: '22:45', kind: 'closes' });
    pickTime('Start time', { hour: '24' });
    expect(last(heard)).toBe('24:00');
    fireEvent.click(field());
    expect(within(screen.getByRole('radiogroup', { name: 'Start time minute' })).getAllByRole('radio').every((r) => r.disabled)).toBe(true);
    cleanup();
    drawTime();
    fireEvent.click(field());
    expect(screen.queryByRole('radio', { name: '24' })).toBeNull();
  });

  it('a time kept from before that is not on a five is shown as it is, and stays until another is picked', () => {
    const heard = drawTime({ start: '06:07' });
    expect(field().textContent).toBe('06:07');
    fireEvent.click(field());
    fireEvent.keyDown(document.activeElement, { key: 'Escape' });
    expect(heard).not.toHaveBeenCalled();
  });

  // An arrow key picks every number it passes, so the first whole time it makes is on the way to the one that is wanted.
  const arrow = (part, words) => {
    fireEvent.keyDown(document.activeElement, { key: 'ArrowRight' });
    const to = within(screen.getByRole('radiogroup', { name: `Start time ${part}` })).getByRole('radio', { name: words });
    to.focus();
    fireEvent.click(to);
  };
  it('by the arrow keys, the box stays open on the way to the time that is wanted, until Done', () => {
    const heard = drawTime();
    fireEvent.click(field());
    arrow('hour', '18');
    for (const minute of ['05', '10', '15', '20', '25', '30']) arrow('minute', minute);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(last(heard)).toBe('18:30');
  });

  it('the keys start on the hour that is picked, or on the first where none is', () => {
    const at = () => document.activeElement.closest('label').textContent;
    drawTime({ start: '18:45' });
    fireEvent.click(field());
    expect(at()).toBe('18');
    cleanup();
    drawTime();
    fireEvent.click(field());
    expect(at()).toBe('00');
  });

  it('by the arrow keys, going round to midnight at the end of the day leaves the box open too', () => {
    const heard = drawTime({ kind: 'closes' });
    fireEvent.click(field());
    arrow('hour', '24');
    expect(last(heard)).toBe('24:00');
    expect(screen.getByRole('dialog', { name: 'Start time: pick a time' })).toBeTruthy();
    arrow('hour', '23');
    expect(last(heard)).toBe('23:00');
  });

  it('a mouse or a thumb closes it with the press that completes the time, also after the keys were used', () => {
    const heard = drawTime();
    fireEvent.click(field());
    arrow('hour', '06');
    const half = within(screen.getByRole('radiogroup', { name: 'Start time minute' })).getByRole('radio', { name: '30' });
    fireEvent.pointerDown(half.closest('label'));
    fireEvent.click(half);
    expect(last(heard)).toBe('06:30');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('switched off, it does not open', () => {
    drawTime({ disabled: true });
    fireEvent.click(field());
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('an amount is saved as it was typed', () => {
  // The browser's own box keeps "1." while a person is on their way to 1.5; a plain box over a number loses the point.
  it.each([
    ['150', 150],
    ['1.5', 1.5],
    ['0.75', 0.75],
    ['12.50', 12.5],
    ['.5', 0.5],
    ['1,5', 1.5],
  ])('%s, a key at a time, is %d to a form that keeps a number', (typed, saved) => {
    const heard = vi.fn();
    render(<Held start={0} heard={heard}>{(value, set) => <AmountInput label="Grams" value={value} onChange={(text) => set(Number(text))} />}</Held>);
    const box = screen.getByLabelText('Grams');
    fireEvent.change(box, { target: { value: '' } });
    for (const key of typed) fireEvent.change(box, { target: { value: box.value + key } });
    expect(box.value).toBe(typed);
    expect(last(heard)).toBe(saved);
  });

  it.each(['', '-', '1e', '1,500', '1.2.3', '1,2,3', '--5'])('%j is no number, never a guess at one', (typed) => expect(amountOf(typed)).toBe(''));

  it("gives a form that keeps words the same words as the browser's own number box", () => {
    const theirs = vi.fn();
    const ours = vi.fn();
    render(<input type="number" step="any" aria-label="theirs" onChange={(e) => theirs(e.target.value)} />);
    render(<Held start="" heard={ours}>{(value, set) => <AmountInput label="ours" value={value} onChange={set} />}</Held>);
    for (const text of ['31', '3.25', '-2', '']) {
      fireEvent.change(screen.getByLabelText('theirs'), { target: { value: text } });
      fireEvent.change(screen.getByLabelText('ours'), { target: { value: text } });
    }
    expect(ours.mock.calls).toEqual(theirs.mock.calls);
  });

  it('shows the new number when the form changes it (another measure)', () => {
    const view = render(<AmountInput label="Grams" value={150} onChange={() => {}} />);
    view.rerender(<AmountInput label="Grams" value={1.5} onChange={() => {}} />);
    expect(screen.getByLabelText('Grams').value).toBe('1.5');
  });
});

describe('pressing the words over a control', () => {
  it('picks nothing: the name of a row of chips is not its first chip', () => {
    const heard = vi.fn();
    render(<PickField label="Coach (optional)" options={[{ value: '', label: 'No coach' }, { value: 'u1', label: 'Asha Rao' }]} value="u1" onChange={heard} hint="Who leads it" />);
    fireEvent.click(screen.getByText('Coach (optional)'));
    fireEvent.click(screen.getByText('Who leads it'));
    expect(heard).not.toHaveBeenCalled();
    pickLine('Coach (optional)', 'No coach');
    expect(heard.mock.calls).toEqual([['']]);
  });
});

describe('a list in groups', () => {
  const people = [
    { value: '', label: 'Everyone' },
    { value: 'a', label: 'Asha Rao' },
    { value: 'b', label: 'Ben Cole', group: 'No longer on staff' },
    { value: 'c', label: 'Cara Diaz', group: 'No longer on staff' },
  ];
  it('says each group once over its lines, and the words of a group cannot be picked', () => {
    const heard = vi.fn();
    render(<PickList label="Who" options={people} value="" onChange={heard} />);
    fireEvent.click(screen.getByRole('combobox', { name: 'Who' }));
    const words = screen.getAllByText('No longer on staff');
    expect(words).toHaveLength(1);
    expect(words[0].compareDocumentPosition(screen.getByRole('option', { name: 'Ben Cole' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(words[0]);
    expect(heard).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('option', { name: 'Cara Diaz' }));
    expect(heard.mock.calls).toEqual([['c']]);
  });
  it('the keys go over the words of a group', () => {
    const heard = vi.fn();
    render(<PickList label="Who" options={people} value="a" onChange={heard} />);
    const who = screen.getByRole('combobox', { name: 'Who' });
    for (const key of ['ArrowDown', 'ArrowDown', 'Enter']) fireEvent.keyDown(who, { key });
    expect(heard.mock.calls).toEqual([['b']]);
    expect(linesOf('Who')).toEqual(['Everyone', 'Asha Rao', 'Ben Cole', 'Cara Diaz']);
  });
});

describe('ticks', () => {
  it.each([
    ['a line', (props) => <TickLine {...props}>Manage members</TickLine>],
    ['a chip', (props) => <TickChip {...props}>Manage members</TickChip>],
    ['a tick alone', (props) => <TickBox {...props} label="Manage members" />],
  ])('%s says ticked and not ticked, and does nothing while it is off', (_name, draw) => {
    const heard = vi.fn();
    const view = render(<Held start={false} heard={heard}>{(checked, onChange) => draw({ checked, onChange })}</Held>);
    const box = screen.getByRole('checkbox', { name: 'Manage members' });
    fireEvent.click(box);
    fireEvent.click(box);
    expect(heard.mock.calls).toEqual([[true], [false]]);
    view.unmount();
    render(draw({ checked: false, onChange: heard, disabled: true }));
    expect(screen.getByRole('checkbox', { name: 'Manage members' }).disabled).toBe(true);
  });
});

describe('Escape inside a panel closes what is open in it first', () => {
  const PLACES = ['One', 'Two', 'Three', 'Four', 'Five'].map((label) => ({ value: label, label }));
  it.each([
    ['a list', <PickList key="l" label="Place" options={PLACES} value="One" onChange={() => {}} />, 'combobox', 'listbox'],
    ['a calendar', <DatePick key="d" label="Place" value="" today="2026-12-27" onChange={() => {}} />, 'button', 'dialog'],
  ])('%s, and the panel stays', (_name, control, role, opens) => {
    const onClose = vi.fn();
    render(
      <SidePanel title="Add event" onClose={onClose}>
        {control}
      </SidePanel>,
    );
    const at = screen.getByRole(role, { name: 'Place' });
    at.focus();
    fireEvent.click(at);
    const before = screen.getAllByRole(opens).length;
    fireEvent.keyDown(at, { key: 'Escape' });
    expect(screen.queryAllByRole(opens)).toHaveLength(before - 1);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(at, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the clock', <TimePick key="t" label="Start time" kind="opens" value="18:00" clockFormat="24h" onChange={() => {}} />, 'Start time', () => screen.queryByRole('radiogroup', { name: 'Start time hour' })],
    ['the time zones', <ZonePick key="z" label="Time zone" value="Asia/Tokyo" zones={['Asia/Tokyo', 'Europe/London']} held={[]} country="JP" onChange={() => {}} />, 'Time zone', () => screen.queryByRole('combobox', { name: 'Search time zones' })],
  ])('%s too, in a box in the middle', (_name, control, label, inside) => {
    const onClose = vi.fn();
    render(
      <MiddleBox label="Edit" onClose={onClose}>
        {control}
      </MiddleBox>,
    );
    fireEvent.click(screen.getByRole('button', { name: label }));
    expect(inside()).not.toBeNull();
    fireEvent.keyDown(document.activeElement, { key: 'Escape' });
    expect(inside()).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document.activeElement, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('a number that is not a whole one', () => {
  // The number box gives a form what was typed ("1.5", never 15), so each form it is in has to refuse it.
  const event = { ...newEventDraft(), name: 'Open Day', startsOn: '2026-10-17', startTime: '10:00', endsOn: '2026-10-17', endTime: '13:00', unlimited: false };
  const challenge = { ...newChallengeDraft(), name: 'January', startsOn: '2027-01-01', endsOn: '2027-01-31', win: 'target' };
  const rules = { opensDays: 7, freeCancelMinutes: 120, handoverMinutes: 1440, waitlistMax: 10 };
  const booking = bookingSettingsDraft(rules, { opensDays: 7, freeCancelMinutes: 120 });
  const FORMS = [
    ["a class's length", (n) => runFieldsProblem({ minutes: n, places: '10', unlimited: false }), '45'],
    ["a class's places", (n) => runFieldsProblem({ minutes: '45', places: n, unlimited: false }), '10'],
    ["an event's places", (n) => eventProblem({ ...event, places: n }), '10'],
    ["a challenge's target", (n) => challengeProblem({ ...challenge, target: n }, '2026-12-28'), '10'],
    ["a trainer's session", (n) => (hoursFormProblem({ ...hoursDraft(null), offers: false, sessionMinutes: n }) ?? null), '45'],
    ['the days booking opens', (n) => bookingSettingsProblem({ ...booking, opensDays: n }), '10'],
  ];
  it.each(FORMS)('%s refuses it, and takes a whole one', (_what, problem, whole) => {
    expect(problem(whole)).toBeNull();
    for (const typed of ['1.5', '-5', '10.5', '1,5', '-', '', '0.1']) expect(problem(typed), typed).not.toBeNull();
  });
});

describe('the calendar', () => {
  // The browser's own date box kept the keys on itself; without this the next Tab started again at the top of the panel.
  it.each([
    ['a day is picked', (sheet) => fireEvent.click(sheet.getByRole('button', { name: 'Tue 29 Dec 2026' }))],
    ['it is cleared', (sheet) => fireEvent.click(sheet.getByRole('button', { name: 'No end date' }))],
    ['Escape shuts it', () => fireEvent.keyDown(document.activeElement, { key: 'Escape' })],
  ])('the keys are back on the date when %s', (_what, leave) => {
    render(<Held start="2026-12-28">{(value, set) => <DatePick label="End date" value={value} today="2026-12-28" emptyText="No end date" onChange={set} onClear={() => set('')} />}</Held>);
    const date = screen.getByRole('button', { name: 'End date' });
    fireEvent.click(date);
    const sheet = within(screen.getByRole('dialog', { name: 'End date: pick a date' }));
    sheet.getByRole('button', { name: 'Tue 29 Dec 2026' }).focus();
    leave(sheet);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(date);
  });

  it('pressing something else on the page shuts it and leaves the keys on what was pressed', () => {
    render(
      <>
        <DatePick label="End date" value="" today="2026-12-28" onChange={() => {}} />
        <input aria-label="Name" />
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'End date' }));
    const name = screen.getByLabelText('Name');
    fireEvent.mouseDown(name);
    name.focus();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(name);
  });

  it('a day of any year can be picked where the form takes any day: the list of years never stops it', () => {
    const heard = vi.fn();
    render(<Held start="" heard={heard}>{(value, set) => <DatePick label="Date to close" value={value} today="2026-12-27" yearSelect onChange={set} />}</Held>);
    pickDay('Date to close', '2026-08-30');
    pickDay('Date to close', '2027-01-26');
    expect(heard.mock.calls).toEqual([['2026-08-30'], ['2027-01-26']]);
    fireEvent.click(screen.getByRole('button', { name: 'Date to close' }));
    pickLine('Year', '2008');
    fireEvent.click(screen.getByRole('button', { name: 'Thu 31 Jan 2008' }));
    expect(last(heard)).toBe('2008-01-31');
    expect(screen.getByRole('button', { name: 'Date to close' }).textContent).toBe('Thu 31 Jan 2008');
  });

  // Half a row is 257 px in a panel, and seven full-size days are 358.
  it.each([
    ['a field on the left opens to the right', { left: 20, width: 257 }, { width: '358px', marginLeft: '0px' }],
    ['a field on the right moves back as far as it must', { left: 290, width: 257 }, { width: '358px', marginLeft: '-101px' }],
    ['a field wide enough is left alone', { left: 20, width: 529 }, { width: '', marginLeft: '' }],
  ])('keeps its days full size: %s', (_what, at, style) => {
    render(
      <div data-testid="panel" style={{ overflowY: 'auto', paddingLeft: '20px', paddingRight: '20px' }}>
        <div data-testid="half" />
        <div data-testid="days" />
      </div>,
    );
    const [panel, half, days] = ['panel', 'half', 'days'].map((id) => screen.getByTestId(id));
    Object.defineProperty(panel, 'clientWidth', { value: 567 });
    Object.defineProperty(document.documentElement, 'clientWidth', { value: 1366, configurable: true });
    panel.getBoundingClientRect = () => ({ left: 0, width: 567 });
    half.getBoundingClientRect = () => at;
    keepWidth(days, half, 358);
    expect({ width: days.style.width, marginLeft: days.style.marginLeft }).toEqual(style);
    // One that floats over the page is placed the same way.
    keepWidth(days, half, 358, 'left');
    expect(days.style.left).toBe(style.marginLeft);
  });
});

describe('the time zone', () => {
  const ZONES = ['America/New_York', 'Asia/Calcutta', 'Asia/Tokyo', 'Europe/London', 'Europe/Berlin'];
  const draw = (value, heard = vi.fn(), held = []) => {
    render(<Held start={value} heard={heard}>{(zone, set) => <ZonePick label="Time zone" value={zone} onChange={set} zones={ZONES} held={held} country="US" />}</Held>);
    return heard;
  };
  const open = () => fireEvent.click(screen.getByRole('button', { name: 'Time zone' }));

  it('is said as a place, found by a search, and saved as its code', () => {
    const heard = draw('Asia/Calcutta');
    const box = screen.getByRole('button', { name: 'Time zone' });
    expect(box.textContent).toBe('India · GMT+5:30');
    open();
    expect(screen.getAllByRole('option')[0].textContent).toMatch(/^New York, United States · GMT-[45]$/);
    fireEvent.change(screen.getByRole('combobox', { name: 'Search time zones' }), { target: { value: 'tokyo' } });
    const found = screen.getAllByRole('option');
    expect(found.map((o) => o.textContent)).toEqual(['Japan · GMT+9']);
    fireEvent.click(found[0]);
    expect(heard.mock.calls).toEqual([['Asia/Tokyo']]);
    expect(box.value).toBe('Asia/Tokyo');
  });

  it("the business's own code is never swapped for another spelling of the same zone", () => {
    const heard = draw('Asia/Kolkata', vi.fn(), ['Asia/Kolkata']);
    open();
    const india = screen.getAllByRole('option', { name: /^India ·/ });
    expect(india).toHaveLength(1);
    expect(india[0].getAttribute('aria-selected')).toBe('true');
    fireEvent.click(india[0]);
    expect(heard).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Time zone' }).value).toBe('Asia/Kolkata');
  });

  it('by the keys: typed, one line down, Enter; and words that match nothing say what to try', () => {
    const heard = draw('');
    expect(screen.getByRole('button', { name: 'Time zone' }).textContent).toBe('Choose a time zone');
    open();
    const search = screen.getByRole('combobox', { name: 'Search time zones' });
    fireEvent.change(search, { target: { value: 'atlantis' } });
    expect(screen.getByRole('status').textContent).toBe('No match. Try the nearest big city, or your country.');
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(heard).not.toHaveBeenCalled();
    fireEvent.change(search, { target: { value: 'europe' } });
    fireEvent.keyDown(search, { key: 'ArrowDown' });
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(heard.mock.calls).toEqual([['Europe/Berlin']]);
  });
});
