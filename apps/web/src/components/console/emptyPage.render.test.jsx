import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import EmptyPage from './EmptyPage';
import { PAGE_ICONS } from './consoleIcons';

afterEach(cleanup);

describe('a page with nothing on it yet', () => {
  it.each([
    ['No classes yet.', ['No classes yet.']],
    ['No posts yet. Write your first one above.', ['No posts yet.', 'Write your first one above.']],
    ['No leads yet. Add them here. Or use Import leads.', ['No leads yet.', 'Add them here. Or use Import leads.']],
    ['Nobody has a streak: no one has been checked in.', ['Nobody has a streak: no one has been checked in.']],
  ])('%s: every word is kept, the first sentence as its title', (words, lines) => {
    render(<EmptyPage page="classes" words={words} testId="none" />);
    const said = screen.getByTestId('none');
    expect([...said.children].map((p) => p.textContent)).toEqual(lines);
    expect(said.children[0].className).toBe('c-empty-t');
    expect([...said.children].map((p) => p.textContent).join(' ')).toBe(words);
  });

  it('has a picture for every page of the menu, which a screen reader passes over, and the button that starts it', () => {
    for (const page of Object.keys(PAGE_ICONS)) {
      const { container } = render(
        <EmptyPage page={page} words="Nothing yet.">
          <button type="button">Add one</button>
        </EmptyPage>,
      );
      expect(container.querySelector('.c-empty-ic[aria-hidden="true"] svg'), page).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Add one' })).toBeTruthy();
      cleanup();
    }
  });
});
