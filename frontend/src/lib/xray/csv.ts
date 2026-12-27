/** Ordinary comma-separated splitting (used for tags and users). */
export function splitCsv(value?: string): string[] {
  if (!value) return [];
  return String(value)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}
