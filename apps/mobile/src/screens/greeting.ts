/** The old website's greeting for the hour on the person's clock (its Dashboard.jsx, deleted 2026-12-07). */
export function greetingAt(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}
