// A section that folds (`ConsoleSection`), on the pages that still use it. These were Settings'
// own tests until V11-a gave Settings a side list with one section at a time; the folding,
// and the rule that a section holding an error opens itself, are kept here.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { ConsoleSection } from './ConsoleStates';
import { SettingsSectionContext } from './settingsSectionState';

afterEach(cleanup);

function Failing() {
  const [error, setError] = useState('We couldn’t load this.');
  return (
    <ConsoleSection title="Opening times" summary="Your opening times." forceOpen={error !== null}>
      {error !== null ? (
        <button type="button" onClick={() => setError(null)}>
          Try again
        </button>
      ) : (
        <p>Loaded.</p>
      )}
    </ConsoleSection>
  );
}

describe('a section that folds', () => {
  it('starts closed, its heading still saying what it is, and says so to a screen reader', () => {
    render(
      <ConsoleSection title="Opening times" summary="Your opening times.">
        <p>Inside</p>
      </ConsoleSection>,
    );
    const heading = screen.getByRole('button', { name: /^Opening times/ });
    expect(heading.getAttribute('aria-expanded')).toBe('false');
    expect(heading.getAttribute('aria-controls')).toBeNull();
    expect(screen.queryByText('Inside')).toBeNull();
    fireEvent.click(heading);
    expect(heading.getAttribute('aria-expanded')).toBe('true');
    expect(document.getElementById(heading.getAttribute('aria-controls'))).not.toBeNull();
    expect(screen.getByText('Inside')).toBeTruthy();
    fireEvent.click(heading);
    expect(screen.queryByText('Inside')).toBeNull();
  });

  /** THE ANTI-SILENCE RULE: a section holding an error opens itself and cannot be tapped shut. */
  it('opens itself over an error and cannot be tapped shut over it', () => {
    render(<Failing />);
    const heading = screen.getByRole('button', { name: /^Opening times/ });
    expect(screen.getByText('Try again')).toBeTruthy();
    fireEvent.click(heading);
    expect(screen.getByText('Try again')).toBeTruthy();
  });

  /** T3 round 1, Low-1: Try again must not shut the section under the click; after that it folds. */
  it('stays open through a Try again, then folds like any other', () => {
    render(<Failing />);
    fireEvent.click(screen.getByText('Try again'));
    const heading = screen.getByRole('button', { name: /^Opening times/ });
    expect(heading.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('Loaded.')).toBeTruthy();
    fireEvent.click(heading);
    expect(heading.getAttribute('aria-expanded')).toBe('false');
  });

  it('inside Settings it is always open, with no fold, and tells the side list its line', () => {
    const told = [];
    render(
      <SettingsSectionContext.Provider value={{ id: 'x', report: (id, part, state) => told.push([id, part, state]) }}>
        <ConsoleSection title="Opening times" summary="Your opening times.">
          <p>Inside</p>
        </ConsoleSection>
      </SettingsSectionContext.Provider>,
    );
    expect(screen.getByText('Inside')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Opening times/ })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Opening times' })).toBeTruthy();
    expect(told.at(-1)).toEqual(['x', 'main', { line: 'Your opening times.', attention: false, unsaved: false }]);
  });
});
