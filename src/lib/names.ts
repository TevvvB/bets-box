export function cleanDisplayName(raw: string): string | null {
  const cleaned = raw.replace(/[\u0000-\u001F\u007F]/g, "").trim().replace(/\s+/g, " ");
  if (cleaned.length < 1 || cleaned.length > 40) return null;
  return cleaned;
}

/** League-wide identity for a display name: trimmed, collapsed spaces, lower case. */
export function displayNameKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

export function formatPoints(points: number): string {
  return `${new Intl.NumberFormat("en-US").format(points)} pts`;
}
