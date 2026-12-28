// THE LIGHT · DARK · AUTO SWITCH ITSELF (33b): pressed, by keys, in a second tab, on a device that keeps nothing or is
// full, and Auto as the device goes from day to night. The rule it follows is `consoleLook.test.js`'s.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const KEY = 'kwazo.console.look';
let deviceLight = false;
const watching = new Set();
const device = (light) =>
  act(() => {
    deviceLight = light;
    for (const changed of watching) changed();
  });

/** The switch on a page that takes the look, drawn afresh as after a reload: nothing is remembered but what is kept. */
async function page() {
  vi.resetModules();
  const { default: LookChoice } = await import('./LookChoice');
  const { useConsoleLook } = await import('./useConsoleLook');
  function Page() {
    return (
      <div data-testid="page" className={`t-${useConsoleLook()}`}>
        <LookChoice />
      </div>
    );
  }
  return render(
    <MemoryRouter>
      <Page />
    </MemoryRouter>,
  );
}
const look = () => [screen.getByTestId('page').className, document.documentElement.dataset.consoleLook];
const chosen = () => screen.getAllByRole('radio').filter((r) => r.getAttribute('aria-checked') === 'true').map((r) => r.textContent);
const press = (name) => fireEvent.click(screen.getByRole('radio', { name }));

beforeEach(() => {
  window.localStorage.clear();
  deviceLight = false;
  watching.clear();
  vi.stubGlobal('matchMedia', () => ({
    get matches() {
      return deviceLight;
    },
    addEventListener: (_what, changed) => watching.add(changed),
    removeEventListener: (_what, changed) => watching.delete(changed),
  }));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Light · Dark · Auto', () => {
  it('starts on Dark, changes the page as it is pressed, and is there again after a reload', async () => {
    const first = await page();
    expect([chosen(), look()]).toEqual([['Dark'], ['t-dark', 'dark']]);
    press('Light');
    expect([chosen(), look()]).toEqual([['Light'], ['t-light', 'light']]);
    expect(window.localStorage.getItem(KEY)).toBe('light');
    first.unmount();
    // Off the console, the browser's page is its own again.
    expect(document.documentElement.dataset.consoleLook).toBeUndefined();
    await page();
    expect([chosen(), look()]).toEqual([['Light'], ['t-light', 'light']]);
  });

  it('the arrows move and choose, round from the last to the first, and Home and End go to the ends', async () => {
    await page();
    const key = (k) => fireEvent.keyDown(document.activeElement, { key: k });
    screen.getByRole('radio', { name: 'Dark' }).focus();
    const heard = ['ArrowRight', 'ArrowRight', 'ArrowLeft', 'Home', 'End'].map((k) => (key(k), [chosen()[0], document.activeElement.textContent]));
    expect(heard).toEqual([['Auto', 'Auto'], ['Light', 'Light'], ['Auto', 'Auto'], ['Light', 'Light'], ['Auto', 'Auto']]);
    // Tab stops once, on the one chosen.
    expect(screen.getAllByRole('radio').filter((r) => r.tabIndex === 0)).toEqual([document.activeElement]);
  });

  it('Auto follows the device as it changes, and a choice does not', async () => {
    await page();
    press('Auto');
    expect(look()).toEqual(['t-dark', 'dark']);
    device(true);
    expect(look()).toEqual(['t-light', 'light']);
    press('Dark');
    expect(look()).toEqual(['t-dark', 'dark']);
    device(false);
    device(true);
    expect(look()).toEqual(['t-dark', 'dark']);
  });

  it('a second tab that chose changes this one', async () => {
    await page();
    window.localStorage.setItem(KEY, 'light');
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: KEY, newValue: 'light' })));
    expect([chosen(), look()]).toEqual([['Light'], ['t-light', 'light']]);
  });

  // Full: an old choice can be read and a new one cannot be kept. The press must still change the page.
  it('a device that keeps an old choice and refuses a new one still changes, until another tab chooses', async () => {
    window.localStorage.setItem(KEY, 'light');
    await page();
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    press('Dark');
    expect([chosen(), look()]).toEqual([['Dark'], ['t-dark', 'dark']]);
    full.mockRestore();
    window.localStorage.setItem(KEY, 'light');
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: KEY, newValue: 'light' })));
    expect(chosen()).toEqual(['Light']);
  });

  it('a device that keeps nothing at all still changes', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('refused', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('refused', 'SecurityError');
    });
    await page();
    press('Light');
    expect([chosen(), look()]).toEqual([['Light'], ['t-light', 'light']]);
  });
});
