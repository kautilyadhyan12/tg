// Where a business picks its website's look (ROADMAP Stage 2 item 29, Q3; Q13-a): the four still looks drawn small in the
// colour picked, and each style shown by its own first drawing for the business's kind.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { ColourPicker, LookPicker, StillHere } from './GymPageLook';

afterEach(cleanup);

const pick = (props) => {
  const onChange = vi.fn();
  render(<LookPicker value="clean" colour="orange" orgType="gym" disabled={false} onChange={onChange} {...props} />);
  return onChange;
};
const choice = (name) => within(screen.getByRole('radiogroup', { name: 'Look' })).getByRole('radio', { name: new RegExp(`^${name}`) });

describe('the looks to pick from', () => {
  it('the four still looks, then the eight that move, each with the line that says what it is', () => {
    pick();
    expect(within(screen.getByRole('radiogroup', { name: 'Look' })).getAllByRole('radio').map((r) => r.querySelector('.c-w6').textContent)).toEqual(['Clean', 'Bold', 'Big photo', 'Calm', 'Comic', 'X-ray', 'Paper cutouts', 'Liquid', 'Pull-back', 'Flyover', '3D gallery', 'Dots']);
    for (const name of ['Comic', 'X-ray', 'Paper cutouts', 'Liquid', 'Pull-back', 'Flyover', '3D gallery', 'Dots']) expect(choice(name).textContent, name).toMatch(/It moves as visitors scroll\.$/);
  });

  it.each([
    ['pilates_studio', 'pilates_studio'],
    ['clinic', 'personal_trainer'],
    [undefined, 'gym'],
  ])('each style is shown by a picture a %s website would have', (orgType, kind) => {
    pick({ orgType });
    for (const [name, look] of [
      ['Comic', 'comic'],
      ['X-ray', 'xray'],
      ['Paper cutouts', 'cutouts'],
      ['Pull-back', 'pull'],
      ['Flyover', 'flyover'],
      ['3D gallery', 'gallery'],
    ]) {
      const img = choice(name).querySelector('img');
      expect(img.getAttribute('src')).toMatch(new RegExp(`/${look}/${kind}/thumb\\.webp$`));
      // A drawing of the look, not something to be read out: the look's name says it.
      expect(img.getAttribute('alt')).toBe('');
    }
    // Liquid and Dots are their own dots, in the colour picked.
    expect(choice('Dots').innerHTML).toContain(`/dots/${kind}/wide-figure.webp`);
    expect(choice('Dots').innerHTML).toContain(`/dots/${kind}/wide-sun.webp`);
    expect(choice('Liquid').innerHTML).toContain(`/liquid/${kind}/wide-shape.webp`);
  });

  it('the last colour is called what it is on the look picked: Black on a light page, White on a dark one (Kd, 2026-12-23)', () => {
    const { rerender } = render(<ColourPicker value="black" look="clean" disabled={false} onChange={() => {}} />);
    expect(screen.getByRole('radio', { name: 'Black' })).toBeTruthy();
    expect(screen.getByText('Colour: Black')).toBeTruthy();
    rerender(<ColourPicker value="black" look="bold" disabled={false} onChange={() => {}} />);
    expect(screen.queryByRole('radio', { name: 'Black' })).toBeNull();
    expect(screen.getByRole('radio', { name: 'White' })).toBeTruthy();
    expect(screen.getByText('Colour: White')).toBeTruthy();
  });

  it.each([
    ['Comic', 'comic'],
    ['X-ray', 'xray'],
    ['Paper cutouts', 'cutouts'],
    ['Liquid', 'liquid'],
    ['Pull-back', 'pull'],
    ['Flyover', 'flyover'],
    ['3D gallery', 'gallery'],
    ['Dots', 'dots'],
  ])('pressing %s picks it', (name, key) => {
    const onChange = pick();
    fireEvent.click(choice(name));
    expect(onChange).toHaveBeenCalledWith(key);
  });
});

// Q14-b: an owner whose computer has its animations off picks Comic, "It moves as visitors scroll", and sees nothing move.
describe('on a device set to less motion', () => {
  const less = (on) => vi.stubGlobal('matchMedia', () => ({ matches: on, addEventListener: () => {}, removeEventListener: () => {} }));
  afterEach(() => vi.unstubAllGlobals());

  it('a design that moves says why it stands still here, with a button to see it move, and one to keep it still again', () => {
    less(true);
    const onMoves = vi.fn();
    const { rerender } = render(<StillHere look="comic" moves={false} onMoves={onMoves} />);
    expect(screen.getByRole('status').textContent).toContain('This device is set to less motion, so Comic stays still here. Most visitors see it move.');
    fireEvent.click(screen.getByRole('button', { name: 'Show it moving' }));
    expect(onMoves).toHaveBeenCalledWith(true);
    rerender(<StillHere look="comic" moves onMoves={onMoves} />);
    expect(screen.getByRole('status').textContent).toContain('Comic moves as you scroll your website here.');
    fireEvent.click(screen.getByRole('button', { name: 'Keep it still' }));
    expect(onMoves).toHaveBeenLastCalledWith(false);
  });

  it('nothing is said of a still look, nor on any other device', () => {
    less(true);
    const { rerender } = render(<StillHere look="clean" moves={false} onMoves={() => {}} />);
    expect(screen.queryByTestId('still-here')).toBeNull();
    less(false);
    rerender(<StillHere look="comic" moves={false} onMoves={() => {}} />);
    expect(screen.queryByTestId('still-here')).toBeNull();
  });
});
