/** The soft colours a person's initials sit on (`c-tone-…` in console.css). */
export const TONES = ['blue', 'green', 'violet', 'pink', 'amber', 'orange'];

/** A person's own colour, worked out from their name, so it is the same one on every page and every device and nothing is
 *  kept: capitals and extra spaces make no difference. With no name it is null, and the initials keep the plain one. */
export function toneOf(name) {
  const said = (name ?? '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
  if (said === '') return null;
  let sum = 2166136261;
  for (const letter of said) sum = Math.imul(sum ^ (letter.codePointAt(0) ?? 0), 16777619) >>> 0;
  return TONES[((sum ^ (sum >>> 15)) >>> 0) % TONES.length] ?? null;
}

/** The class of the menu's own initials, which are not a `c-avatar`. */
export function withTone(name, own) {
  const tone = toneOf(name);
  return [own, tone === null ? '' : `c-tone-${tone}`].filter((c) => c !== '').join(' ');
}

/** The class of a person's initials: `size` is any other class they have. */
export function avatarClass(name, size = '') {
  return withTone(name, size === '' ? 'c-avatar' : `c-avatar ${size}`);
}
