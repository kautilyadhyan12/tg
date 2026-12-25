// Where a business picks its website's look (ROADMAP Stage 2 item 29, Q3; Q13-a): the four still looks drawn small in the
// colour picked, and each style shown by its own first drawing for the business's kind.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { GYM_PAGE_LOOKS, showsWheel } from '@app/shared';
import { ColourPicker, LookPicker, StillHere, WheelLine } from './GymPageLook';

afterEach(cleanup);

const pick = (props) => {
  const onChange = vi.fn();
  render(<LookPicker value="clean" colour="orange" orgType="gym" disabled={false} onChange={onChange} {...props} />);
  return onChange;
};
const choice = (name) => within(screen.getByRole('radiogroup', { name: 'Look' })).getByRole('radio', { name: new RegExp(`^${name}`) });

// Kd, 2026-12-24: "whose pic will be used in the wheel ?"
describe('under 3D gallery: whose pictures are on its wheel', () => {
  const line = (n, look = 'gallery') => {
    const onOpen = vi.fn();
    render(<WheelLine draft={{ look, photos: [{ key: 'top', place: 'main' }, ...Array.from({ length: n }, (_, i) => ({ key: String(i), place: 'wheel' }))] }} disabled={false} onOpen={onOpen} />);
    return onOpen;
  };
  it.each([
    [0, 'The wheel at the top shows our pictures. Add your own photos to show your place.', 'Add photos to the wheel'],
    [1, 'The wheel at the top shows 1 photo of yours, and our pictures. Add 4 more to show only yours.', 'Change the wheel’s photos'],
    [4, 'The wheel at the top shows 4 photos of yours, and our pictures. Add 1 more to show only yours.', 'Change the wheel’s photos'],
    [5, 'The wheel at the top shows your 5 photos.', 'Change the wheel’s photos'],
    [10, 'The wheel at the top shows your 10 photos.', 'Change the wheel’s photos'],
  ])('%i of its own', (n, words, button) => {
    const onOpen = line(n);
    expect(screen.getByText(words)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: button }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
  it.each([
    [0, 'The walls show our pictures. Add your own photos to show your place.', 'Add photos to the walls'],
    [3, 'The walls show 3 photos of yours, and our pictures. Add 2 more to show only yours.', 'Change the photos on the walls'],
    [5, 'The walls show your 5 photos.', 'Change the photos on the walls'],
  ])('Showroom, %i of its own: the same photos, on its walls', (n, words, button) => {
    const onOpen = line(n, 'showroom');
    expect(screen.getByText(words)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: button }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
  it.each([
    [0, 'The boards along the track show our pictures. Add your own photos to show your place.', 'Add photos to the boards'],
    [2, 'The boards along the track show 2 photos of yours, and our pictures. Add 3 more to show only yours.', 'Change the photos on the boards'],
    [7, 'The boards along the track show your 7 photos.', 'Change the photos on the boards'],
  ])('Drive, %i of its own: the same photos, on its boards', (n, words, button) => {
    const onOpen = line(n, 'drive');
    expect(screen.getByText(words)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: button }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
  it.each(GYM_PAGE_LOOKS.filter((look) => !showsWheel(look)))('%s has no wheel, and no line about one', (look) => {
    line(3, look);
    expect(screen.queryByTestId('wheel-line')).toBeNull();
  });
});

describe('the looks to pick from', () => {
  it('the four still looks, then the ten that move, each with the line that says what it is', () => {
    pick();
    expect(within(screen.getByRole('radiogroup', { name: 'Look' })).getAllByRole('radio').map((r) => r.querySelector('.c-w6').textContent)).toEqual(['Clean', 'Bold', 'Big photo', 'Calm', 'Comic', 'X-ray', 'Paper cutouts', 'Liquid', 'Pull-back', 'Flyover', '3D gallery', 'Dots', 'Showroom', 'Drive']);
    for (const name of ['Comic', 'X-ray', 'Paper cutouts', 'Liquid', 'Pull-back', 'Flyover', '3D gallery', 'Dots', 'Showroom', 'Drive']) expect(choice(name).textContent, name).toMatch(/It moves as visitors scroll\.$/);
  });

  // Drive's line said "a small car visitors can drive" after driving by hand was taken out (Q13-d's review).
  it('no line promises visitors a thing to do but scroll', () => {
    pick();
    for (const one of within(screen.getByRole('radiogroup', { name: 'Look' })).getAllByRole('radio')) {
      const does = [...one.textContent.matchAll(/visitors (\w+)/g)].map(([, what]) => what);
      expect(does.filter((what) => what !== 'scroll'), one.textContent).toEqual([]);
    }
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
      ['Showroom', 'showroom'],
      ['Drive', 'drive'],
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

  it('a design that could not be shown moving here says so, on any device, with a button to try again', () => {
    for (const [asks, moves] of [[false, false], [true, true]]) {
      less(asks);
      const onAgain = vi.fn();
      const { unmount } = render(<StillHere look="drive" moves={moves} onMoves={() => {}} gaveUp onAgain={onAgain} />);
      expect(screen.getByRole('status').textContent).toContain('Drive could not be shown moving on this device, so it stays still here. Most visitors see it move.');
      expect(screen.getAllByRole('button').map((one) => one.textContent)).toEqual(['Try again']);
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(onAgain).toHaveBeenCalledTimes(1);
      unmount();
    }
    const { container } = render(<StillHere look="clean" moves={false} onMoves={() => {}} gaveUp onAgain={() => {}} />);
    expect(container.textContent).toBe('');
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
