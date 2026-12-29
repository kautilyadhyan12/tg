// How a test uses the console's own controls, as a person does: the field is pressed, then what is wanted. `scope` finds
// the field; what opens over the page (the clock) is looked for in the whole document. Found by their labels, which is
// many times quicker than by role on a whole page.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';

const rowOf = (label, scope) => scope.queryAllByLabelText(label).find((el) => el.getAttribute('role') === 'radiogroup') ?? null;
const listOf = (label) => screen.getAllByLabelText(label).find((el) => el.getAttribute('role') === 'listbox');
const fieldOf = (label, scope) => scope.getAllByLabelText(label).find((el) => el.getAttribute('role') === 'combobox');

/** Picks the line that says `words` from the list, or the row of chips, called `label`. */
export function pickLine(label, words, scope = screen) {
  const row = rowOf(label, scope);
  if (row !== null) {
    fireEvent.click(within(row).getByLabelText(words));
    return;
  }
  fireEvent.click(fieldOf(label, scope));
  fireEvent.click(within(listOf(label)).getByText(words).closest('[role="option"]'));
}

/** The words of what is picked in the list, or the row of chips, called `label`; '' when nothing is. */
export function pickedLine(label, scope = screen) {
  const row = rowOf(label, scope);
  if (row !== null) return [...row.querySelectorAll('input')].find((radio) => radio.checked)?.closest('label').textContent ?? '';
  return fieldOf(label, scope).textContent;
}

/** The words of every line the list, or the row of chips, called `label` offers. The list is shut again. */
export function linesOf(label, scope = screen) {
  const row = rowOf(label, scope);
  if (row !== null) return [...row.querySelectorAll('label')].map((chip) => chip.textContent);
  const field = fieldOf(label, scope);
  fireEvent.click(field);
  const lines = [...listOf(label).querySelectorAll('[role="option"]')].map((line) => line.textContent);
  fireEvent.click(field);
  return lines;
}

/** Every line the time zone called `label` offers, left open. */
export function zoneLines(label, scope = screen) {
  fireEvent.click(scope.getByLabelText(label));
  return within(listOf(label)).getAllByRole('option').map((line) => line.textContent);
}

/** Picks a time zone by its place ("France", "New York, United States"): opened, searched, pressed. */
export function pickZone(label, place, scope = screen) {
  fireEvent.click(scope.getByLabelText(label));
  fireEvent.change(screen.getByLabelText(`Search ${label.toLowerCase()}s`), { target: { value: place.replace(',', '') } });
  const line = [...listOf(label).querySelectorAll('[role="option"]')].find((option) => option.textContent.startsWith(`${place} · `));
  fireEvent.click(line);
}

/** Presses the parts of a time that are given, as they are written on the business's clock. */
export function pickTime(label, { hour, minute, meridiem }, scope = screen) {
  const field = scope.getByLabelText(label);
  if (field.getAttribute('aria-expanded') !== 'true') fireEvent.click(field);
  const press = (part, words) => fireEvent.click(within(screen.getByLabelText(`${label} ${part}`)).getByLabelText(words));
  if (hour !== undefined) press('hour', hour);
  if (minute !== undefined) press('minute', minute);
  if (meridiem !== undefined) press('AM or PM', meridiem);
  const clock = screen.queryByLabelText(`${label}: pick a time`);
  if (clock !== null) fireEvent.click(within(clock).getByText('Done'));
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Picks a day ("2026-09-20") from the calendar called `label`, turning the months as a person would. */
export function pickDay(label, day, scope = screen) {
  fireEvent.click(scope.getByLabelText(label));
  const sheet = within(screen.getByLabelText(`${label}: pick a date`));
  const [year, month, date] = day.split('-').map(Number);
  const wanted = year * 12 + month - 1;
  const shown = () => {
    const words = sheet.getByLabelText('Next month').parentElement.textContent;
    return Number(/\d{4}/.exec(words)[0]) * 12 + MONTHS.findIndex((name) => words.includes(name));
  };
  for (let turns = 0; shown() !== wanted && turns < 60; turns += 1) {
    fireEvent.click(sheet.getByLabelText(shown() > wanted ? 'Previous month' : 'Next month'));
  }
  fireEvent.click(sheet.getByLabelText(new RegExp(`^[A-Z][a-z]{2} ${String(date)} `)));
}

// The ways to pay are found by what they send ("cash", "terminal"), as Square's own say the card in their words.
const ways = (row) => [...row.querySelectorAll('input[type="radio"]')];
/** Presses one way to pay in `row`, the group called "Payment method" or "How you gave it back". A way switched off takes no
 *  press, as in a browser; `fireEvent` alone would choose it. */
export const pickWay = (row, value) => {
  const way = ways(row).find((w) => w.value === value);
  if (!way.disabled) fireEvent.click(way);
};
/** Waits until the page has drawn every answer `ask` has given it. A payment's box opened after that has Square's ways from
 *  the start; one that comes while the box is open takes no press for a second, and a test in a hurry would miss it. */
export async function answered(ask) {
  await waitFor(() => {
    if (ask.mock.results.length === 0) throw new Error('The page has not asked yet.');
  });
  await act(async () => {
    await Promise.allSettled(ask.mock.results.map((result) => result.value));
  });
}
/** The way marked in `row`; '' when none is. */
export const pickedWay = (row) => ways(row).find((way) => way.checked)?.value ?? '';
/** Every way in `row`, in the order drawn: what each sends, and its words. */
export const wayValues = (row) => ways(row).map((way) => way.value);
export const wayWords = (row) => ways(row).map((way) => way.closest('label').textContent);
