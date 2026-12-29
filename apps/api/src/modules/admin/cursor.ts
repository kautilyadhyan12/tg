// Where the next page of an admin list starts: the last row's own instant in microseconds, and its id.
export function cursorOf(row: { created_us: string; id: string }): string {
  return `${row.created_us}_${row.id}`;
}

export function parseCursor(after: string | undefined): { us: string; id: string } | null {
  if (after === undefined) return null;
  const cut = after.indexOf("_");
  return { us: after.slice(0, cut), id: after.slice(cut + 1) };
}
