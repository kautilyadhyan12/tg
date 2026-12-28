/** LIGHT · DARK · AUTO (spec Part 3 §17.7; Kd, 2026-12-27): the look each device's own user chose for the console, kept
 *  in the browser. Auto follows the device. Nobody chose yet: Dark, as the console always was. */
export const LOOK_KEY = 'kwazo.console.look';
export const LOOKS = [
  { key: 'light', label: 'Light' },
  { key: 'dark', label: 'Dark' },
  { key: 'auto', label: 'Auto' },
];

/** What this device keeps, or null where it keeps nothing the app knows. */
export function readLook(storage) {
  try {
    const kept = storage?.getItem(LOOK_KEY) ?? null;
    return LOOKS.some((l) => l.key === kept) ? kept : null;
  } catch {
    return null;
  }
}

/** Whether this device kept it. Where it did not, the look still changes, until the page is opened again. */
export function writeLook(storage, choice) {
  if (!storage) return false;
  try {
    storage.setItem(LOOK_KEY, choice);
    return true;
  } catch {
    return false;
  }
}

/** The look drawn: the person's choice, Auto as the device is set. A development build opened with `?look=light` or
 *  `?look=dark` draws that one, whatever was chosen: how a page is looked at in both. */
export function consoleLook(choice, deviceIsLight, search = '', isDev = false) {
  const asked = isDev ? new URLSearchParams(search).get('look') : null;
  if (asked === 'light' || asked === 'dark') return asked;
  if (choice === 'auto') return deviceIsLight ? 'light' : 'dark';
  return choice === 'light' ? 'light' : 'dark';
}
