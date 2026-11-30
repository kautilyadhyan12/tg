// Overview's Join codes in the third look (V11-f).
//
// THE WORST THING THIS JOB COULD DO: a button on one join code switches off, replaces or removes a
// DIFFERENT code, so people holding that code are turned away at the door. So the first tests: with
// several codes on screen, each button and each question reaches only the code whose row it is in,
// and a refusal is said in that row, never in another. Then the busy list: up to 100 codes stay in
// their own box, the first few on a tablet or a phone until View all.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent, within } from '@testing-library/react';

vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    orgService: { updateCode: vi.fn(), rotateCode: vi.fn(), removeCode: vi.fn(), createCode: vi.fn() },
  };
});

const { orgService } = await import('../../api/orgsApi');
const JoinCodesPanel = (await import('./JoinCodesPanel')).default;

const GYM = '11111111-1111-4111-8111-111111111111';
const code = (c, over = {}) => ({ code: c, label: 'Front Desk', paused: false, expiresAt: null, maxUses: null, joined: 0, ...over });
const AAAAAA = code('AAAAAA', { paused: true });
const BBBBBB = code('BBBBBB');
const CCCCCC = code('CCCCCC', { paused: true });
const MANAGE = ['codes.manage', 'org.manage'];

function draw(codes, over = {}) {
  const onChanged = vi.fn().mockResolvedValue(undefined);
  render(<JoinCodesPanel gymId={GYM} codes={codes} orgType="gym" privileges={MANAGE} onChanged={onChanged} {...over} />);
  return { onChanged };
}
const rowOf = (c) => within(screen.getByText(c, { selector: '.c-jcodes-code' }).closest('li'));
const refusal = (message) => Object.assign(new Error('refused'), { isAxiosError: true, response: { status: 409, data: { error: 'conflict', message } } });

beforeEach(() => {
  vi.resetAllMocks();
  orgService.updateCode.mockResolvedValue({ data: {} });
  orgService.rotateCode.mockResolvedValue({ data: {} });
  orgService.removeCode.mockResolvedValue({ data: {} });
});
afterEach(() => {
  cleanup();
  document.documentElement.style.overflow = '';
});

describe('the worst thing: a button on one code changes another', () => {
  it('Switch off and Switch on reach only the code whose row they are in', async () => {
    // Two working codes: the one pressed is not the first in the list.
    draw([AAAAAA, BBBBBB, code('DDDDDD'), CCCCCC]);
    fireEvent.click(rowOf('DDDDDD').getByRole('button', { name: 'Switch off' }));
    await waitFor(() => expect(orgService.updateCode).toHaveBeenCalledTimes(1));
    expect(orgService.updateCode).toHaveBeenCalledWith(GYM, 'DDDDDD', { paused: true });
    fireEvent.click(rowOf('CCCCCC').getByRole('button', { name: 'Switch on' }));
    await waitFor(() => expect(orgService.updateCode).toHaveBeenCalledTimes(2));
    expect(orgService.updateCode).toHaveBeenLastCalledWith(GYM, 'CCCCCC', { paused: false });
  });

  it("Replace asks about its own code, and Replace it replaces only that one", async () => {
    draw([AAAAAA, BBBBBB, CCCCCC]);
    fireEvent.click(rowOf('CCCCCC').getByRole('button', { name: 'Replace' }));
    const ask = within(screen.getByRole('dialog', { name: 'Replace CCCCCC?' }));
    expect(ask.getByText(/Replace CCCCCC\? You get a new code/)).toBeTruthy();
    expect(ask.queryByText(/AAAAAA|BBBBBB/)).toBeNull();
    expect(orgService.rotateCode).not.toHaveBeenCalled();
    fireEvent.click(ask.getByRole('button', { name: 'Replace it' }));
    await waitFor(() => expect(orgService.rotateCode).toHaveBeenCalledTimes(1));
    expect(orgService.rotateCode).toHaveBeenCalledWith(GYM, 'CCCCCC');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it.each([
    ['Keep it', () => fireEvent.click(screen.getByRole('button', { name: 'Keep it' }))],
    ['Escape', () => fireEvent.keyDown(document, { key: 'Escape' })],
    ['pressing outside', () => fireEvent.click(screen.getByTestId('box-outside'))],
  ])('Replace and Remove: %s changes nothing', (_way, leave) => {
    draw([AAAAAA, BBBBBB]);
    fireEvent.click(rowOf('BBBBBB').getByRole('button', { name: 'Replace' }));
    leave();
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(rowOf('AAAAAA').getByRole('button', { name: 'Remove' }));
    leave();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(orgService.rotateCode).not.toHaveBeenCalled();
    expect(orgService.removeCode).not.toHaveBeenCalled();
  });

  it('Remove asks about its own code and removes only that one; a working code has no Remove', async () => {
    draw([AAAAAA, BBBBBB, CCCCCC]);
    expect(rowOf('BBBBBB').queryByRole('button', { name: 'Remove' })).toBeNull();
    fireEvent.click(rowOf('AAAAAA').getByRole('button', { name: 'Remove' }));
    const ask = within(screen.getByRole('dialog', { name: 'Take AAAAAA off this list?' }));
    expect(ask.getByText(/stays a member, and their history is kept/)).toBeTruthy();
    fireEvent.click(ask.getByRole('button', { name: 'Remove it' }));
    await waitFor(() => expect(orgService.removeCode).toHaveBeenCalledTimes(1));
    expect(orgService.removeCode).toHaveBeenCalledWith(GYM, 'AAAAAA');
  });

  it("Limits' Save sends only the code whose limits were opened", async () => {
    draw([AAAAAA, BBBBBB, CCCCCC]);
    fireEvent.click(rowOf('BBBBBB').getByRole('button', { name: 'Limits' }));
    fireEvent.click(rowOf('BBBBBB').getByRole('button', { name: 'One more' }));
    fireEvent.click(rowOf('BBBBBB').getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(orgService.updateCode).toHaveBeenCalledTimes(1));
    expect(orgService.updateCode).toHaveBeenCalledWith(GYM, 'BBBBBB', { expiresAt: null, maxUses: 1 });
  });

  it("a refusal is said inside the question, which stays open on the same code; nothing is said in another row", async () => {
    orgService.rotateCode.mockRejectedValue(refusal('This code changed. Please try again.'));
    draw([AAAAAA, BBBBBB, CCCCCC]);
    fireEvent.click(rowOf('CCCCCC').getByRole('button', { name: 'Replace' }));
    const dialog = screen.getByRole('dialog', { name: 'Replace CCCCCC?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Replace it' }));
    expect(await within(dialog).findByRole('alert')).toBeTruthy();
    expect(within(dialog).getByText('This code changed. Please try again.')).toBeTruthy();
    expect(rowOf('AAAAAA').queryByRole('alert')).toBeNull();
    expect(rowOf('BBBBBB').queryByRole('alert')).toBeNull();
    // Put down, the refusal stays under that code's own buttons.
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep it' }));
    expect(rowOf('CCCCCC').getByRole('alert').textContent).toBe('This code changed. Please try again.');
    expect(rowOf('BBBBBB').queryByRole('alert')).toBeNull();
  });

  it("a refusal is not carried into the next question or Limits on that code", async () => {
    orgService.updateCode.mockRejectedValue(refusal('2 people have already joined with this code.'));
    draw([AAAAAA, BBBBBB, CCCCCC]);
    fireEvent.click(rowOf('BBBBBB').getByRole('button', { name: 'Switch off' }));
    expect(await rowOf('BBBBBB').findByRole('alert')).toBeTruthy();
    fireEvent.click(rowOf('BBBBBB').getByRole('button', { name: 'Replace' }));
    const dialog = screen.getByRole('dialog', { name: 'Replace BBBBBB?' });
    expect(within(dialog).queryByRole('alert')).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep it' }));
    expect(rowOf('BBBBBB').queryByRole('alert')).toBeNull();
    fireEvent.click(rowOf('BBBBBB').getByRole('button', { name: 'Switch off' }));
    expect(await rowOf('BBBBBB').findByRole('alert')).toBeTruthy();
    fireEvent.click(rowOf('BBBBBB').getByRole('button', { name: 'Limits' }));
    expect(rowOf('BBBBBB').queryByRole('alert')).toBeNull();
  });

  it("a refused Switch off is said under that code's buttons", async () => {
    orgService.updateCode.mockRejectedValue(refusal('2 people have already joined with this code.'));
    draw([AAAAAA, BBBBBB, CCCCCC]);
    fireEvent.click(rowOf('BBBBBB').getByRole('button', { name: 'Switch off' }));
    expect(await rowOf('BBBBBB').findByRole('alert')).toBeTruthy();
    expect(rowOf('AAAAAA').queryByRole('alert')).toBeNull();
    expect(rowOf('CCCCCC').queryByRole('alert')).toBeNull();
  });

  // Keep it on a question left open as a business lapses: readOnlyConsole.render.test.jsx.
  it('a business that has lapsed: every change is greyed', () => {
    draw([AAAAAA, BBBBBB], { readOnly: true });
    for (const name of ['Switch on', 'Switch off', 'Limits', 'New code']) {
      for (const b of screen.getAllByRole('button', { name })) expect(b.disabled).toBe(true);
    }
    expect(screen.getAllByRole('button', { name: /^Replace$|Remove/ }).every((b) => b.disabled)).toBe(true);
  });
});

describe('a busy list never stretches the page', () => {
  const hundred = Array.from({ length: 100 }, (_, i) => code(`C${String(i).padStart(5, '0')}`));

  it('up to 100 codes in one box; past the first 3 marked for a tablet or a phone until View all', () => {
    draw(hundred);
    const list = screen.getByRole('list', { name: 'Your join codes' });
    expect(list.className).toContain('c-jcodes-list');
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(100);
    expect(rows.slice(0, 3).every((r) => !r.className.includes('c-jcodes-later'))).toBe(true);
    expect(rows.slice(3).every((r) => r.className.includes('c-jcodes-later'))).toBe(true);
    const more = screen.getByRole('button', { name: 'View all 100 codes' });
    expect(more.className).toContain('c-jcodes-more');
    fireEvent.click(more);
    expect(within(list).getAllByRole('listitem').some((r) => r.className.includes('c-jcodes-later'))).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'View fewer' }));
    expect(within(list).getAllByRole('listitem')[3].className).toContain('c-jcodes-later');
  });

  it('three codes or fewer: no View all', () => {
    draw([AAAAAA, BBBBBB, CCCCCC]);
    expect(screen.queryByRole('button', { name: /View all/ })).toBeNull();
  });

  it('at 100 codes New code is greyed and the line says why', () => {
    draw(hundred);
    expect(screen.getByRole('button', { name: 'New code' }).disabled).toBe(true);
    expect(screen.getByText(/holding the most codes it can/)).toBeTruthy();
  });
});
