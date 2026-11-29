// The one middle value every tool sets numbers with (the engine's bug hunt, 2026-11-29, C1: two tools took the upper of
// the two middle values of an even count and two their average, so "at least" rules got more room than their note said).

/** The middle value; of an even count, the mean of the two in the middle. 0 for none. */
export function median(values: readonly number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? (s[mid] ?? 0) : ((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2;
}
