/** The old website's greeting for the hour on the person's clock (its Dashboard.jsx, deleted 2026-12-07). */
export function greetingAt(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

/** The name the person typed, for the greeting; null while it is still one the server starts an account with: "New User"
 *  (Apple or Google gave no name) or the front of its email in small letters (43a; `displayNameFromEmail` in the api). "Ravi" typed by ravi@gmail.com shows. */
export function typedName(user: { displayName: string; email: string | null }): string | null {
  const name = user.displayName.trim();
  const front = (user.email ?? "").split("@")[0]?.trim().slice(0, 100) ?? "";
  return name === "" || name === "New User" || name === front ? null : name;
}
