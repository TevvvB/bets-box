/** Keep the first row for each id. A join that repeats a parent must not show up twice. */
export function oneRowPerId<T extends { id: string }>(rows: T[]): T[] {
  const seen = new Map<string, T>();
  for (const row of rows) {
    if (!seen.has(row.id)) seen.set(row.id, row);
  }
  return [...seen.values()];
}
