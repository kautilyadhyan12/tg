// A NAME NOBODY TYPED (Kd, 2026-12-26: "need to ask the name instead of guessing from email"). An account made with an email
// code starts on the front of its email, and one made with Google or Apple that gave none on "New User". Neither is shown
// as a person's name anywhere, and the console asks for the real one before anything else.

/** Whether an account's name is still the one it was made with. The front of the email with a capital is a name typed. */
export function isMadeUpName(name: string | null | undefined, email: string | null | undefined): boolean {
  const held = (name ?? "").trim();
  const front = ((email ?? "").split("@")[0] ?? "").trim().slice(0, 100);
  // A name has a letter: "-", digits alone and characters nobody can see name nobody.
  return !/\p{L}/u.test(held.replace(/[\u3164\u115F\u1160\uFFA0]/gu, "")) || held === "New User" || held.includes("@") || (front !== "" && held === front);
}

/** Said where a name is typed, of one that is not. */
export const NOT_A_NAME = "Type your name, not your email address.";

/** A name as it is kept: one that is the front of the email in small letters gets its capital ("ravi", typed by
 *  ravi@…, is Ravi). Null where it still names nobody: empty, or an email address. */
export function nameAsTyped(typed: string, email: string | null | undefined): string | null {
  const name = typed.replace(/\s+/gu, " ").trim();
  if (!isMadeUpName(name, email)) return name;
  const capital = name.charAt(0).toLocaleUpperCase("en") + name.slice(1);
  return isMadeUpName(capital, email) ? null : capital;
}
