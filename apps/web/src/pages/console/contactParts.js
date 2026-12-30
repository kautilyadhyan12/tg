// A phone number and an email address as they are read (33e). Only how they are drawn: the text on the page stays exactly
// what is kept, so a number copied from it finds the same person in every search.

/** The country codes of one and two digits (ITU-T E.164); every other is three. */
const SHORT_CODES = /^(?:1|7|2[07]|3[0-469]|4[013-9]|5[1-8]|6[0-6]|8[1246]|9[0-58])/;
/** How a country writes its numbers, where it is not in threes and fours: India 98123 45678, the UK 7700 900123. */
const OWN_GROUPS = { 91: [5, 5], 44: [4, 6] };
const GROUPS = { 7: [3, 4], 8: [4, 4], 9: [3, 3, 3], 10: [3, 3, 4], 11: [3, 4, 4], 12: [4, 4, 4] };

/** "+919812345678" as ["+91", "98123", "45678"]; anything not kept with its country code, whole. */
export function phoneGroups(phone) {
  const digits = /^\+(\d{8,15})$/.exec(phone)?.[1];
  if (digits === undefined) return [phone];
  const code = SHORT_CODES.exec(digits)?.[0] ?? digits.slice(0, 3);
  const rest = digits.slice(code.length);
  const own = OWN_GROUPS[code];
  const sizes = own !== undefined && own[0] + own[1] === rest.length ? own : GROUPS[rest.length];
  if (sizes === undefined) return [`+${code}`, rest];
  let at = 0;
  return [`+${code}`, ...sizes.map((size) => rest.slice(at, (at += size)))];
}

/** Where an email address may go on to the next line: before its @ and its dots. */
export const emailParts = (email) => email.split(/(?=[@.])/);
